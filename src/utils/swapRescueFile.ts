import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import { SwapType } from "boltz-swaps/types";

import { config } from "../config";
import { swapStatusPending } from "../consts/SwapStatus";
import { downloadJson } from "./download";
import type { ChainSwap, SomeSwap } from "./swapCreator";

// SwapSha B5 (blueprint D36 item 3, D68): one small file per swap, saved
// before the user pays (Mike's choice, Dec 12).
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

export const swapRescueFileKind = "swapsha-swap-rescue";
export const swapRescueFileVersion = 1;

export type SwapRescueLeg = {
    tree: ChainSwap["lockupDetails"]["swapTree"];
    /** The key's index under the rescue key */
    keyIndex: number;
    lockupAddress: string;
    serverPublicKey: string;
    timeoutBlockHeight: number;
    amount: number;
};

export type SwapRescueFile = {
    kind: typeof swapRescueFileKind;
    version: typeof swapRescueFileVersion;
    network: string;
    id: string;
    type: SwapType.Chain;
    /** Seconds */
    createdAt: number;
    from: string;
    to: string;
    /** Hex; the preimage itself comes from the rescue key */
    preimageHash: string;
    /** Where the swap was to pay out */
    claimAddress: string;
    /** The user's own lockup, to refund after its timeout */
    refundDetails: SwapRescueLeg;
    /** The provider's lockup, to claim with the preimage */
    claimDetails: SwapRescueLeg;
};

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

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

const validLeg = (value: unknown): value is SwapRescueLeg =>
    isObject(value) &&
    isObject(value.tree) &&
    Number.isInteger(value.keyIndex) &&
    typeof value.lockupAddress === "string" &&
    typeof value.serverPublicKey === "string" &&
    Number.isInteger(value.timeoutBlockHeight) &&
    Number.isInteger(value.amount);

/** Reads a swap rescue file; throws an Error that says what is wrong */
export const validateSwapRescueFile = (data: unknown): SwapRescueFile => {
    if (!isObject(data) || data.kind !== swapRescueFileKind) {
        throw new Error("This is not a SwapSha swap rescue file.");
    }
    if (data.version !== swapRescueFileVersion) {
        throw new Error(
            `This swap rescue file has version ${String(data.version)}; this page reads version ${swapRescueFileVersion}.`,
        );
    }
    if (
        typeof data.id !== "string" ||
        data.type !== SwapType.Chain ||
        typeof data.network !== "string" ||
        typeof data.from !== "string" ||
        typeof data.to !== "string" ||
        typeof data.preimageHash !== "string" ||
        !validLeg(data.refundDetails) ||
        !validLeg(data.claimDetails)
    ) {
        throw new Error("This swap rescue file is incomplete.");
    }
    return data as SwapRescueFile;
};
