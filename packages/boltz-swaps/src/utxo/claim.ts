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
};

export type ChainSwapUtxoClaimResult = {
    transactionHex: string;
    transactionId: string;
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
    const claimTx = await createAdjustedClaim(
        asset,
        params.receiveAmount,
        details,
        decoded.script,
    );

    return { claimTx, details, tweaked, boltzPublicKey };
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

    const { claimTx, details, tweaked, boltzPublicKey } =
        await buildAdjustedTaprootClaim({ ...params, cooperative });

    if (!cooperative) {
        return {
            transactionHex: txToHex(claimTx),
            transactionId: txToId(claimTx),
        };
    }

    try {
        const sigHash = hashForWitnessV1(asset, details, claimTx, 0);

        const withNonce = tweaked.message(sigHash).generateNonce();

        setCooperativeWitness(
            asset,
            claimTx,
            0,
            await aggregateCooperative({ withNonce, boltzPublicKey, claimTx }),
        );

        return {
            transactionHex: txToHex(claimTx),
            transactionId: txToId(claimTx),
        };
    } catch (e) {
        getLogger().warn(warnLabel, e);
        return claimCooperativeUtxo(
            { ...params, cooperative: false },
            aggregateCooperative,
            warnLabel,
        );
    }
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

    return constructClaimTransaction(
        claimDetails,
        destination,
        feeBudget,
        true,
    );
};
