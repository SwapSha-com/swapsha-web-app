import { hex } from "@scure/base";
import {
    type ClaimDetails,
    OutputType,
    SwapTreeSerializer,
    detectSwap,
} from "boltz-core";

import {
    getChainSwapClaimDetails,
    getPartialReverseClaimSignature,
    postChainSwapDetails,
} from "../client.ts";
import { formatError } from "../errors.ts";
import { getLogger } from "../logger.ts";
import {
    type ECKeys,
    createMusig,
    hashForWitnessV1,
    tweakMusig,
} from "./musig.ts";
import {
    type UtxoNetwork,
    decodeAddress,
    getConstructClaimTransaction,
    getOutputAmount,
    getTransaction,
    setCooperativeWitness,
    txToHex,
    txToId,
} from "./transaction.ts";

// SwapSha: BTC on the BLAKE2b chain, or Spamcoin ("SHA256") on the SHA-256
// chain.
export type UtxoAsset = "BTC" | "SHA256";

type SerializedSwapTree = Parameters<
    typeof SwapTreeSerializer.deserializeSwapTree
>[0];

export type PartialSignatureResponse = {
    pubNonce: string;
    partialSignature: string;
};

export type CooperativeSourceClaimInput = {
    asset: UtxoAsset;
    refundKeys: ECKeys;
    sourceSwapTree: SerializedSwapTree;
};

/**
 * Review finding M1 (Dec 18): what the claim has to pay, by the user's own
 * node. Without it the claim's fee is what the provider's lockup leaves over
 * the amount to receive, which the provider alone decides.
 */
export type ClaimFeeTerms = {
    /** sat/vB the chain asks for at the moment */
    feePerVbyte: number;
    /** The most the claim may pay beyond what the swap set aside, in sats */
    maxExtraFee: number;
};

/** The fee the chain asks for is further above the swap's than allowed */
export class ClaimFeeTooHighError extends Error {
    constructor(
        public readonly extraFee: number,
        public readonly maxExtraFee: number,
    ) {
        super(
            `the claim needs ${extraFee} sats more in fees than the swap set aside; the limit is ${maxExtraFee}`,
        );
    }
}

/** How long the provider has to answer with its signature for the claim */
export const COOPERATIVE_CLAIM_WAIT_MS = 30_000;

export type ChainSwapUtxoClaimParams = {
    id: string;
    asset: UtxoAsset;
    network: UtxoNetwork;
    serverPublicKey: string;
    swapTree: SerializedSwapTree;
    claimKeys: ECKeys;
    preimage: Uint8Array;
    claimAddress: string;
    receiveAmount: number;
    lockupTxHex: string;
    cooperativeSource?: CooperativeSourceClaimInput;
    cooperative?: boolean;
    fee?: ClaimFeeTerms;
};

export type ChainSwapUtxoClaimResult = {
    transactionHex: string;
    transactionId: string;
    /** Sats paid beyond what the swap set aside (only with fee terms) */
    extraFee?: number;
    /** Whether the provider signed with the user (only with fee terms) */
    cooperative?: boolean;
};

export type ReverseUtxoClaimParams = {
    id: string;
    asset: UtxoAsset;
    network: UtxoNetwork;
    serverPublicKey: string;
    swapTree: SerializedSwapTree;
    claimKeys: ECKeys;
    preimage: Uint8Array;
    claimAddress: string;
    receiveAmount: number;
    lockupTxHex: string;
    cooperative?: boolean;
    fee?: ClaimFeeTerms;
};

const isNotEligibleForCooperativeClaim = (err: unknown): boolean =>
    formatError(err) === "swap not eligible for a cooperative claim";

export const createCooperativeSourceClaimSignature = async (
    id: string,
    input: CooperativeSourceClaimInput,
): Promise<PartialSignatureResponse | undefined> => {
    try {
        const serverClaimDetails = await getChainSwapClaimDetails(id);

        const boltzClaimPublicKey = hex.decode(serverClaimDetails.publicKey);
        const theirClaimKeyAgg = createMusig(
            input.refundKeys,
            boltzClaimPublicKey,
        );
        // The provider computes the message for the chain of the source
        // lockup (unified on the BLAKE2b chain) and sends it as
        // transactionHash; this side only adds its partial signature.
        const tweaked = tweakMusig(
            theirClaimKeyAgg,
            SwapTreeSerializer.deserializeSwapTree(input.sourceSwapTree).tree,
        );

        const withNonce = tweaked
            .message(hex.decode(serverClaimDetails.transactionHash))
            .generateNonce();

        const aggNonces = withNonce.aggregateNonces([
            [boltzClaimPublicKey, hex.decode(serverClaimDetails.pubNonce)],
        ]);
        const session = aggNonces.initializeSession();
        const signed = session.signPartial();

        return {
            pubNonce: hex.encode(withNonce.publicNonce),
            partialSignature: hex.encode(signed.ourPartialSignature),
        };
    } catch (err) {
        if (isNotEligibleForCooperativeClaim(err)) {
            getLogger().debug(
                `Backend already broadcast their claim for chain swap ${id}`,
            );
            return undefined;
        }
        throw err;
    }
};

const buildAdjustedTaprootClaim = async (params: {
    asset: UtxoAsset;
    network: UtxoNetwork;
    serverPublicKey: string;
    swapTree: SerializedSwapTree;
    claimKeys: ECKeys;
    preimage: Uint8Array;
    claimAddress: string;
    receiveAmount: number;
    lockupTxHex: string;
    cooperative: boolean;
    fee?: ClaimFeeTerms;
}) => {
    const { asset, network } = params;

    const boltzPublicKey = hex.decode(params.serverPublicKey);
    const tree = SwapTreeSerializer.deserializeSwapTree(params.swapTree);
    const keyAgg = createMusig(params.claimKeys, boltzPublicKey);
    const tweaked = tweakMusig(keyAgg, tree.tree);

    const lockupTx = getTransaction().fromHex(params.lockupTxHex);
    const swapOutput = detectSwap(tweaked.aggPubkey, lockupTx);
    if (swapOutput === undefined) {
        throw new Error("could not find swap output in lockup transaction");
    }

    const details = [
        {
            ...swapOutput,
            cooperative: params.cooperative,
            swapTree: tree,
            privateKey: params.claimKeys.privateKey,
            type: OutputType.Taproot,
            transactionId: txToId(lockupTx),
            internalKey: keyAgg.aggPubkey,
            preimage: params.preimage,
        },
    ] as unknown as ClaimDetails[];

    const decoded = decodeAddress(params.claimAddress, network);
    const { claimTx, extraFee } = await createAdjustedClaim(
        asset,
        params.receiveAmount,
        details,
        decoded.script,
        params.fee,
    );

    return { claimTx, extraFee, details, tweaked, boltzPublicKey };
};

type ClaimBuild = Awaited<ReturnType<typeof buildAdjustedTaprootClaim>>;

type CooperativeClaimContext = {
    withNonce: ReturnType<
        ReturnType<ClaimBuild["tweaked"]["message"]>["generateNonce"]
    >;
    boltzPublicKey: ClaimBuild["boltzPublicKey"];
    claimTx: ClaimBuild["claimTx"];
};

const claimCooperativeUtxo = async (
    params: ChainSwapUtxoClaimParams | ReverseUtxoClaimParams,
    aggregateCooperative: (ctx: CooperativeClaimContext) => Promise<Uint8Array>,
    warnLabel: string,
): Promise<ChainSwapUtxoClaimResult> => {
    const cooperative = params.cooperative ?? true;
    const { asset } = params;

    // Review finding M1: with fee terms, the claim that needs nobody else is
    // built first, at a fee the chain accepts. If that is not possible
    // within the limit, this throws before the provider has heard anything.
    // The secret is given out only with this claim in hand.
    const own =
        params.fee !== undefined || !cooperative
            ? await buildAdjustedTaprootClaim({ ...params, cooperative: false })
            : undefined;
    const ownResult = (): ChainSwapUtxoClaimResult => ({
        transactionHex: txToHex(own!.claimTx),
        transactionId: txToId(own!.claimTx),
        ...(params.fee !== undefined
            ? { extraFee: own!.extraFee, cooperative: false }
            : {}),
    });

    if (!cooperative) {
        return ownResult();
    }

    try {
        const { claimTx, extraFee, details, tweaked, boltzPublicKey } =
            await buildAdjustedTaprootClaim({ ...params, cooperative });
        const sigHash = hashForWitnessV1(asset, details, claimTx, 0);

        const withNonce = tweaked.message(sigHash).generateNonce();

        const signing = aggregateCooperative({
            withNonce,
            boltzPublicKey,
            claimTx,
        });
        setCooperativeWitness(
            asset,
            claimTx,
            0,
            params.fee === undefined
                ? await signing
                : await withinTime(signing, COOPERATIVE_CLAIM_WAIT_MS),
        );

        return {
            transactionHex: txToHex(claimTx),
            transactionId: txToId(claimTx),
            ...(params.fee !== undefined
                ? { extraFee, cooperative: true }
                : {}),
        };
    } catch (e) {
        getLogger().warn(warnLabel, e);
        if (own !== undefined) {
            return ownResult();
        }
        return claimCooperativeUtxo(
            { ...params, cooperative: false },
            aggregateCooperative,
            warnLabel,
        );
    }
};

const withinTime = <T>(promise: Promise<T>, ms: number): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () =>
                reject(
                    new Error(
                        `the provider did not sign within ${ms / 1_000} seconds`,
                    ),
                ),
            ms,
        );
    });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

export const claimChainSwapUtxo = (
    params: ChainSwapUtxoClaimParams,
): Promise<ChainSwapUtxoClaimResult> =>
    claimCooperativeUtxo(
        params,
        async ({ withNonce, boltzPublicKey, claimTx }) => {
            // For a UTXO source, also hand the server our partial signature so
            // it can claim the source cooperatively in the same request.
            const theirSig =
                params.cooperativeSource !== undefined
                    ? await createCooperativeSourceClaimSignature(
                          params.id,
                          params.cooperativeSource,
                      )
                    : undefined;

            const theirPartial = await postChainSwapDetails(
                params.id,
                hex.encode(params.preimage),
                theirSig,
                {
                    index: 0,
                    transaction: txToHex(claimTx),
                    pubNonce: hex.encode(withNonce.publicNonce),
                },
            );

            const aggNonces = withNonce.aggregateNonces([
                [boltzPublicKey, hex.decode(theirPartial.pubNonce)],
            ]);
            const session = aggNonces.initializeSession();
            const withTheirs = session.addPartial(
                boltzPublicKey,
                hex.decode(theirPartial.partialSignature),
            );
            return withTheirs.signPartial().aggregatePartials();
        },
        "Uncooperative Taproot claim because",
    );

export const claimReverseUtxo = (
    params: ReverseUtxoClaimParams,
): Promise<ChainSwapUtxoClaimResult> =>
    claimCooperativeUtxo(
        params,
        async ({ withNonce, boltzPublicKey, claimTx }) => {
            const boltzSig = await getPartialReverseClaimSignature(
                params.id,
                params.preimage,
                withNonce.publicNonce,
                txToHex(claimTx),
                0,
            );

            const aggNonces = withNonce.aggregateNonces([
                [boltzPublicKey, boltzSig.pubNonce],
            ]);
            const session = aggNonces.initializeSession();
            return session
                .signPartial()
                .addPartial(boltzPublicKey, boltzSig.signature)
                .aggregatePartials();
        },
        "Uncooperative reverse Taproot claim because",
    );

const createAdjustedClaim = async (
    asset: string,
    receiveAmount: number,
    claimDetails: ClaimDetails[],
    destination: Uint8Array,
    terms?: ClaimFeeTerms,
) => {
    if (receiveAmount === 0) {
        throw new Error("amount to be received is 0");
    }

    let inputSum = 0;
    for (const details of claimDetails) {
        inputSum += await getOutputAmount(details as never);
    }

    const feeBudget = Math.floor(inputSum - receiveAmount);
    if (feeBudget < 0) {
        throw new Error(
            `cannot construct claim transaction: receiveAmount ${receiveAmount} exceeds available input sum ${inputSum}`,
        );
    }
    const constructClaimTransaction = getConstructClaimTransaction(asset);
    const build = (fee: number) =>
        constructClaimTransaction(claimDetails, destination, fee, true);

    const atBudget = build(feeBudget);
    if (terms === undefined) {
        return { claimTx: atBudget, extraFee: 0 };
    }

    // Review finding M1: the fee is the larger of what the swap set aside
    // and what the user's own node says the chain asks for. What goes
    // beyond the swap's comes out of the amount received, up to a limit.
    if (!Number.isFinite(terms.feePerVbyte) || terms.feePerVbyte <= 0) {
        throw new Error("the fee rate for the claim is not a positive number");
    }
    const needed = Math.ceil(terms.feePerVbyte * atBudget.vsize);
    const extraFee = Math.max(0, needed - feeBudget);
    if (extraFee === 0) {
        return { claimTx: atBudget, extraFee };
    }
    if (extraFee > terms.maxExtraFee) {
        throw new ClaimFeeTooHighError(extraFee, terms.maxExtraFee);
    }
    return { claimTx: build(feeBudget + extraFee), extraFee };
};
