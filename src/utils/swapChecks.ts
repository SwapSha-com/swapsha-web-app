import type { Transaction as BtcTransaction } from "@scure/btc-signer";
import { getChainHeights } from "boltz-swaps/client";
import { getOutputAmount, getTransaction } from "boltz-swaps/utxo";
import log from "loglevel";

import { config } from "../config";
import { BTC, SHA256, getAssetLabel } from "../consts/Assets";
import { decodeAddress, findOutputByScript } from "./compat";
import type { ChainSwap } from "./swapCreator";

// SwapSha B3 (blueprint D36 item 1, D66): what the page checks by itself
// about a chain swap, with limits it holds and does not take from the
// provider.
//
// Upstream already rebuilds both lockup addresses from the swap trees with
// the page's own keys and preimage hash, and checks the amounts against the
// quote (validation.ts). Added here:
//
// - Before the user pays: both timeouts, judged at the block pace limits of
//   D30. The provider's lockup must leave enough time to claim even when
//   blocks come at their fastest; the user's refund must open soon enough
//   even when blocks come at their slowest.
// - Before the page claims, which reveals the preimage: the provider's
//   lockup pays what was promised, and enough blocks are left before the
//   provider can take it back.
//
// Block heights come from the provider's API until chain data comes from
// the user's own nodes (D36 item 2, step B4).

/** A check failed; the message is written for the user */
export class SwapCheckError extends Error {}

/** Minutes per block, fastest and slowest, measured on mainnet (D30, D57) */
export const paceMinutesPerBlock: Record<
    string,
    { fastest: number; slowest: number }
> = {
    [BTC]: { fastest: 3, slowest: 20 },
    [SHA256]: { fastest: 4, slowest: 20 },
};

/** D66 (Dec 12): at least this long to claim, at the fastest pace */
export const minClaimWindowMinutes = 30;
/** D66 (Dec 12): the refund opens within this long, at the slowest pace */
export const maxRefundWaitHours = 48;
/** D66: blocks that must be left before the provider's timeout to claim */
export const minBlocksLeftToClaim = 2;

export type ChainHeights = Record<string, number>;

const heightOf = (heights: ChainHeights, asset: string): number => {
    const height = heights[asset];
    if (!Number.isInteger(height) || height <= 0) {
        throw new SwapCheckError(
            `The block height of ${getAssetLabel(asset)} is not known, so this swap's time limits cannot be checked.`,
        );
    }
    return height;
};

const paceOf = (asset: string) => {
    const pace = paceMinutesPerBlock[asset];
    if (pace === undefined) {
        throw new SwapCheckError(
            `This page holds no block pace for ${getAssetLabel(asset)}, so this swap's time limits cannot be checked.`,
        );
    }
    return pace;
};

type Timeouts = Pick<ChainSwap, "assetSend" | "assetReceive"> & {
    claimDetails: Pick<ChainSwap["claimDetails"], "timeoutBlockHeight">;
    lockupDetails: Pick<ChainSwap["lockupDetails"], "timeoutBlockHeight">;
};

/**
 * The swap's two time limits as the page sees them now: the time to claim
 * the provider's lockup at the fastest pace of its chain, and the wait for
 * the user's own refund at the slowest pace of theirs.
 */
export const chainSwapTimeLimits = (swap: Timeouts, heights: ChainHeights) => {
    const claimBlocks =
        swap.claimDetails.timeoutBlockHeight -
        heightOf(heights, swap.assetReceive);
    const refundBlocks =
        swap.lockupDetails.timeoutBlockHeight -
        heightOf(heights, swap.assetSend);

    return {
        claimBlocks,
        refundBlocks,
        claimMinutes: claimBlocks * paceOf(swap.assetReceive).fastest,
        refundHours: (refundBlocks * paceOf(swap.assetSend).slowest) / 60,
    };
};

/** Throws a SwapCheckError when the swap's timeouts are outside D66 */
export const checkChainSwapTimeLimits = (
    swap: Timeouts,
    heights: ChainHeights,
): void => {
    const limits = chainSwapTimeLimits(swap, heights);

    if (limits.claimMinutes < minClaimWindowMinutes) {
        throw new SwapCheckError(
            `The provider's lockup would leave ${limits.claimBlocks} ${getAssetLabel(swap.assetReceive)} blocks to claim, which can be as little as ${Math.round(limits.claimMinutes)} minutes. This page asks for at least ${minClaimWindowMinutes} minutes.`,
        );
    }
    if (limits.refundBlocks <= 0) {
        throw new SwapCheckError(
            `The refund time limit of this swap is not in the future (${getAssetLabel(swap.assetSend)} block ${swap.lockupDetails.timeoutBlockHeight}).`,
        );
    }
    if (limits.refundHours > maxRefundWaitHours) {
        throw new SwapCheckError(
            `Your refund would open only after ${limits.refundBlocks} ${getAssetLabel(swap.assetSend)} blocks, which can be as long as ${Math.round(limits.refundHours)} hours. This page accepts at most ${maxRefundWaitHours} hours.`,
        );
    }
};

/** The time limits are enforced on mainnet; test networks only warn */
export const enforcesTimeLimits = (): boolean => config.network === "mainnet";

/**
 * Before the payment address is shown: checks the new swap's timeouts
 * against the page's own limits. Throws a SwapCheckError on mainnet; on a
 * test network a failure is logged and the swap goes on.
 */
export const assertChainSwapTimeLimits = async (
    swap: ChainSwap,
): Promise<void> => {
    try {
        checkChainSwapTimeLimits(swap, await fetchHeights());
    } catch (e) {
        if (enforcesTimeLimits()) {
            throw e;
        }
        log.warn(
            `Time limits of swap ${swap.id} (not enforced on ${config.network}):`,
            e,
        );
    }
};

/**
 * Why the page must not claim the provider's lockup now, or undefined when
 * it may. Claiming reveals the preimage: with too few blocks left the claim
 * may not confirm before the provider can take its lockup back, and with
 * less locked than promised the user would be short.
 */
export const providerLockupProblem = ({
    asset,
    blocksLeft,
    lockedAmount,
    promisedAmount,
}: {
    asset: string;
    blocksLeft: number;
    lockedAmount: number | undefined;
    promisedAmount: number;
}): string | undefined => {
    if (lockedAmount === undefined) {
        return "The provider's lockup does not pay this swap's address. Not claiming.";
    }
    if (promisedAmount > 0 && lockedAmount < promisedAmount) {
        return `The provider locked ${lockedAmount} sats, less than the ${promisedAmount} it promised. Not claiming.`;
    }
    if (blocksLeft < minBlocksLeftToClaim) {
        return `Only ${Math.max(blocksLeft, 0)} ${getAssetLabel(asset)} block(s) are left before the provider can take its lockup back, too few for a claim to confirm safely. Not claiming: your secret stays unrevealed. Once this swap has expired, in a few blocks, this page offers the refund of your payment.`;
    }
    return undefined;
};

/**
 * Before the page claims: the provider's lockup, given as the transaction
 * the claim would spend, pays what was promised with enough blocks left.
 * Throws a SwapCheckError otherwise, and when the heights cannot be read.
 */
export const assertProviderLockupClaimable = async (
    swap: ChainSwap,
    lockupTxHex: string,
): Promise<void> => {
    const heights = await fetchHeights();
    const blocksLeft =
        swap.claimDetails.timeoutBlockHeight -
        heightOf(heights, swap.assetReceive);

    const output = findOutputByScript(
        getTransaction().fromHex(lockupTxHex) as BtcTransaction,
        decodeAddress(swap.assetReceive, swap.claimDetails.lockupAddress)
            .script,
    );
    const lockedAmount =
        output === undefined
            ? undefined
            : await getOutputAmount(output as never);

    const problem = providerLockupProblem({
        asset: swap.assetReceive,
        blocksLeft,
        lockedAmount,
        promisedAmount: swap.claimDetails.amount,
    });
    if (problem !== undefined) {
        throw new SwapCheckError(problem);
    }
};

const fetchHeights = async (): Promise<ChainHeights> => {
    try {
        return await getChainHeights();
    } catch (e) {
        log.warn("Could not read the chain heights:", e);
        throw new SwapCheckError(
            "The current block heights could not be read, so this swap's time limits cannot be checked. Reload the page to try again.",
        );
    }
};
