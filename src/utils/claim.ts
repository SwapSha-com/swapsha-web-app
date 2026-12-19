import { hex } from "@scure/base";
import {
    type Musig,
    SwapTreeSerializer,
    type Types,
    detectSwap,
} from "boltz-core";
import { signSubmarineClaim } from "boltz-swaps/submarine";
import { SwapType } from "boltz-swaps/types";
import {
    type ClaimFeeTerms,
    ClaimFeeTooHighError,
    type PartialSignatureResponse,
    type TransactionInterface,
    type UtxoAsset,
    type UtxoNetwork,
    claimChainSwapUtxo,
    claimReverseUtxo,
    createCooperativeSourceClaimSignature,
    createMusig,
    getTransaction,
    tweakMusig,
    txToHex,
} from "boltz-swaps/utxo";
import log from "loglevel";

import { config } from "../config";
import type { AssetType } from "../consts/Assets";
import type { deriveKeyFn } from "../context/Global";
import { broadcastTransaction } from "./blockchain";
import type { ECKeys } from "./ecpair";
import { parsePrivateKey } from "./helper";
import {
    SwapCheckWait,
    claimFeeTerms,
    claimFeeTooHighMessage,
} from "./swapChecks";
import {
    type ChainSwap,
    type ReverseSwap,
    type SubmarineSwap,
    getRelevantAssetForSwap,
} from "./swapCreator";

type ClaimableSwap = ReverseSwap | ChainSwap;

type ClaimTaprootContext = {
    privateKey: ECKeys;
    boltzPublicKey: Uint8Array;
    tree: Types.SwapTree;
    keyAgg: Musig.MusigKeyAgg;
    tweaked: Musig.MusigKeyAgg;
};

const getClaimTaprootContext = (
    deriveKey: deriveKeyFn,
    swap: ClaimableSwap,
): ClaimTaprootContext => {
    const privateKey = parsePrivateKey(
        deriveKey,
        swap.assetReceive as AssetType,
        swap.claimPrivateKeyIndex,
        swap.claimPrivateKey,
    );

    let boltzPublicKey: Uint8Array;
    let tree: ClaimTaprootContext["tree"];

    switch (swap.type) {
        case SwapType.Reverse: {
            if (swap.refundPublicKey === undefined) {
                throw new Error("missing refund public key for reverse swap");
            }
            boltzPublicKey = hex.decode(swap.refundPublicKey);
            tree = SwapTreeSerializer.deserializeSwapTree(swap.swapTree);
            break;
        }

        case SwapType.Chain: {
            boltzPublicKey = hex.decode(swap.claimDetails.serverPublicKey);
            tree = SwapTreeSerializer.deserializeSwapTree(
                swap.claimDetails.swapTree,
            );
            break;
        }
    }

    const keyAgg = createMusig(privateKey, boltzPublicKey);
    const tweaked = tweakMusig(keyAgg, tree.tree);

    return {
        privateKey,
        boltzPublicKey,
        tree,
        keyAgg,
        tweaked,
    };
};

const findSwapOutput = (
    tweaked: ClaimTaprootContext["tweaked"],
    lockupTx: TransactionInterface,
) => detectSwap(tweaked.aggPubkey, lockupTx);

const claimReverseSwap = async (
    deriveKey: deriveKeyFn,
    swap: ReverseSwap,
    lockupTx: TransactionInterface,
    cooperative: boolean = true,
): Promise<TransactionInterface | undefined> => {
    log.info(`Claiming reverse swap cooperatively: ${cooperative}`);

    if (swap.refundPublicKey === undefined) {
        throw new Error("missing refund public key for reverse swap");
    }

    const claimKeys = parsePrivateKey(
        deriveKey,
        swap.assetReceive as AssetType,
        swap.claimPrivateKeyIndex,
        swap.claimPrivateKey,
    );
    const result = await claimReverseUtxo({
        id: swap.id,
        asset: swap.assetReceive as UtxoAsset,
        network: config.network as UtxoNetwork,
        serverPublicKey: swap.refundPublicKey,
        swapTree: swap.swapTree,
        claimKeys,
        preimage: hex.decode(swap.preimage),
        claimAddress: swap.claimAddress,
        receiveAmount: swap.receiveAmount,
        lockupTxHex: txToHex(lockupTx),
        cooperative,
    });

    return getTransaction().fromHex(result.transactionHex);
};

export const createTheirPartialChainSwapSignature = async (
    deriveKey: deriveKeyFn,
    swap: ChainSwap,
): Promise<PartialSignatureResponse | undefined> => {
    return await createCooperativeSourceClaimSignature(swap.id, {
        asset: swap.assetSend as UtxoAsset,
        refundKeys: parsePrivateKey(
            deriveKey,
            swap.assetSend as AssetType,
            swap.refundPrivateKeyIndex,
            swap.refundPrivateKey,
        ),
        sourceSwapTree: swap.lockupDetails.swapTree,
    });
};

const claimChainSwap = async (
    deriveKey: deriveKeyFn,
    swap: ChainSwap,
    lockupTx: TransactionInterface,
    cooperative = true,
    fee?: ClaimFeeTerms,
): Promise<{ transaction: TransactionInterface; extraFee?: number }> => {
    log.info(`Claiming Chain swap cooperatively: ${cooperative}`);

    const claimKeys = parsePrivateKey(
        deriveKey,
        swap.assetReceive as AssetType,
        swap.claimPrivateKeyIndex,
        swap.claimPrivateKey,
    );

    // Cooperatively co-sign the provider's claim of the user's lockup
    const cooperativeSource = {
        asset: swap.assetSend as UtxoAsset,
        refundKeys: parsePrivateKey(
            deriveKey,
            swap.assetSend as AssetType,
            swap.refundPrivateKeyIndex,
            swap.refundPrivateKey,
        ),
        sourceSwapTree: swap.lockupDetails.swapTree,
    };

    const result = await claimChainSwapUtxo({
        id: swap.id,
        asset: swap.assetReceive as UtxoAsset,
        network: config.network as UtxoNetwork,
        serverPublicKey: swap.claimDetails.serverPublicKey,
        swapTree: swap.claimDetails.swapTree,
        claimKeys,
        preimage: hex.decode(swap.preimage),
        claimAddress: swap.claimAddress,
        receiveAmount: swap.receiveAmount,
        lockupTxHex: txToHex(lockupTx),
        cooperativeSource,
        cooperative,
        fee,
    });
    if (fee !== undefined) {
        log.info(
            `Claim of chain swap ${swap.id}: ${fee.feePerVbyte} sat/vB by the own node, ${result.extraFee ?? 0} sats beyond what the swap set aside, signed with the provider: ${result.cooperative === true}`,
        );
    }

    return {
        transaction: getTransaction().fromHex(result.transactionHex),
        extraFee: result.extraFee,
    };
};

export const findSwapOutputVout = (
    deriveKey: deriveKeyFn,
    swap: ClaimableSwap,
    lockupTx: TransactionInterface,
): number | undefined => {
    const { tweaked } = getClaimTaprootContext(deriveKey, swap);
    return findSwapOutput(tweaked, lockupTx)?.vout;
};

export const claim = async <T extends ReverseSwap | ChainSwap>(
    deriveKey: deriveKeyFn,
    swap: T,
    swapStatusTransaction: { hex: string },
    cooperative: boolean,
): Promise<T | undefined> => {
    const asset = getRelevantAssetForSwap(swap);

    const lockupTx = getTransaction().fromHex(swapStatusTransaction.hex);

    let claimTransaction: TransactionInterface | undefined;
    let extraFee: number | undefined;
    if (swap.type === SwapType.Reverse) {
        claimTransaction = await claimReverseSwap(
            deriveKey,
            swap as ReverseSwap,
            lockupTx,
            cooperative,
        );
    } else {
        // Review finding M1 (Dec 18): the fee is judged by the own node
        // before the provider is given anything
        const fee = await claimFeeTerms(swap as ChainSwap);
        try {
            const claimed = await claimChainSwap(
                deriveKey,
                swap as ChainSwap,
                lockupTx,
                cooperative,
                fee,
            );
            claimTransaction = claimed.transaction;
            extraFee = claimed.extraFee;
        } catch (e) {
            if (e instanceof ClaimFeeTooHighError) {
                throw new SwapCheckWait(
                    claimFeeTooHighMessage(
                        swap.assetReceive,
                        e.extraFee,
                        e.maxExtraFee,
                    ),
                );
            }
            throw e;
        }
    }
    if (claimTransaction === undefined) {
        return undefined;
    }

    log.debug("Broadcasting claim transaction");
    const res = await broadcastTransaction(asset, txToHex(claimTransaction));
    log.debug("Claim transaction broadcast result", res);

    if (res.id) {
        swap.claimTx = res.id;
    }
    if (extraFee !== undefined && extraFee > 0) {
        swap.claimExtraFee = extraFee;
    }

    return swap;
};

export const createSubmarineSignature = async (
    deriveKey: deriveKeyFn,
    swap: SubmarineSwap,
) => {
    log.info("Creating cooperative claim signature for", swap.id);

    await signSubmarineClaim({
        id: swap.id,
        asset: swap.assetSend as UtxoAsset,
        swapTree: swap.swapTree,
        claimPublicKey: swap.claimPublicKey,
        refundKeys: parsePrivateKey(
            deriveKey,
            swap.assetSend as AssetType,
            swap.refundPrivateKeyIndex,
            swap.refundPrivateKey,
        ),
        invoice: swap.invoice,
    });
};
