import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import { SwapType } from "boltz-swaps/types";

import { config } from "../config";
import { swapStatusPending } from "../consts/SwapStatus";
import { downloadJson } from "./download";
import type { ChainSwap, SomeSwap } from "./swapCreator";
import {
    type SwapRescueFile,
    type SwapRescueLeg,
    swapRescueFileKind,
    swapRescueFileVersion,
} from "./swapRescueFileFormat";

// SwapSha B5 (blueprint D36 item 3, D68): one small file per swap, saved
// before the user pays (the operator's choice, Dec 12).
//
// The 12-word rescue key gives every swap's keys and preimage, but not what
// they belong to: each swap's two lockup addresses, swap trees, time limits
// and the provider's public keys. Until now only the provider's API handed
// those back (/v2/swap/restore), so a rescue needed the provider. This file
// holds them, so a refund after the timeout, or a claim, can be built from
// the rescue key and this file alone.
//
// It holds no key and no preimage, only the preimage's hash, so by itself it
// can spend nothing. The legs follow the shape of the provider's restore
// record, so the same code reads both.

// The file's shape and its reading live in swapRescueFileFormat.ts, which
// the offline rescue page shares
export {
    type SwapRescueFile,
    type SwapRescueLeg,
    swapRescueFileKind,
    swapRescueFileVersion,
    validateSwapRescueFile,
} from "./swapRescueFileFormat";

/** Chain swaps get a file; the Lightning swap types come with step B6 */
export const hasSwapRescueFile = (
    swap: SomeSwap | null | undefined,
): swap is ChainSwap =>
    swap !== null && swap !== undefined && swap.type === SwapType.Chain;

const leg = (
    details: ChainSwap["lockupDetails"],
    keyIndex: number | undefined,
    name: string,
): SwapRescueLeg => {
    if (keyIndex === undefined) {
        throw new Error(
            `This swap's ${name} key does not come from the rescue key, so no rescue file can be written for it.`,
        );
    }
    return {
        tree: details.swapTree,
        keyIndex,
        lockupAddress: details.lockupAddress,
        serverPublicKey: details.serverPublicKey,
        timeoutBlockHeight: details.timeoutBlockHeight,
        amount: details.amount,
    };
};

export const buildSwapRescueFile = (swap: ChainSwap): SwapRescueFile => ({
    kind: swapRescueFileKind,
    version: swapRescueFileVersion,
    network: config.network,
    id: swap.id,
    type: SwapType.Chain,
    createdAt: Math.floor(swap.date / 1_000),
    from: swap.assetSend,
    to: swap.assetReceive,
    preimageHash: hex.encode(sha256(hex.decode(swap.preimage))),
    claimAddress: swap.claimAddress,
    refundDetails: leg(
        swap.lockupDetails,
        swap.refundPrivateKeyIndex,
        "refund",
    ),
    claimDetails: leg(swap.claimDetails, swap.claimPrivateKeyIndex, "claim"),
});

export const getSwapRescueFileName = (swap: Pick<SomeSwap, "id">) =>
    `swapsha-swap-${swap.id}-DO-NOT-DELETE`;

export const downloadSwapRescueFile = (swap: ChainSwap) => {
    downloadJson(getSwapRescueFileName(swap), buildSwapRescueFile(swap), true);
};

/**
 * Whether the page must have the user save the swap's rescue file before it
 * shows where to pay: a chain swap whose file was not saved yet and that is
 * not paid yet. Swaps made before B5 that are already under way are left
 * alone.
 */
export const needsSwapRescueFile = (
    swap: SomeSwap | null | undefined,
): boolean =>
    hasSwapRescueFile(swap) &&
    swap.rescueFileSaved !== true &&
    (swap.status === undefined ||
        swap.status === swapStatusPending.SwapCreated);
