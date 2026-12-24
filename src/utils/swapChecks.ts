import { hex } from "@scure/base";
import type { Transaction as BtcTransaction } from "@scure/btc-signer";
import { getChainHeights } from "boltz-swaps/client";
import { getOutputAmount, getTransaction } from "boltz-swaps/utxo";
import log from "loglevel";

import { config } from "../config";
import { BTC, SHA256, getAssetLabel, smallUnitName } from "../consts/Assets";
import {
    decodeAddress,
    findOutputByScript,
    findOutputIndexesByScript,
} from "./compat";
import {
    OwnNodeError,
    type OwnNodeOutput,
    getOwnNodeFeeRate,
    getOwnNodeHeight,
    getOwnNodeOutput,
    hasOwnNode,
} from "./ownNodes";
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
// B4 (D36 item 2, D67): block heights come from the install's own nodes,
// and before the page claims, its own node must show the provider's lockup
// in a block, paying this swap's address what was promised. The provider's
// word is taken for neither. The operator's choice (Dec 12): when a node
// cannot be reached or is not in sync, the page stops and waits
// (SwapCheckWait). Without own nodes set up (the tests, a development build),
// heights come from the provider's API as in B3.

/** A check failed; the message is written for the user */
export class SwapCheckError extends Error {}

/**
 * A check cannot pass yet and may later: a node is not answering or not in
 * sync, or does not show the provider's lockup in a block. The page waits
 * and tries again.
 */
export class SwapCheckWait extends SwapCheckError {}

/**
 * A wait that is the swap's normal course: the provider's lockup does not
 * have all its confirmations yet. The swap's page shows it as progress, not
 * as a problem (a tester, Dec 21: the page looked stuck).
 */
export class SwapCheckProgress extends SwapCheckWait {
    constructor(
        message: string,
        public readonly confirmations: number,
        public readonly needed: number,
    ) {
        super(message);
    }
}

/** Minutes per block, fastest and slowest, measured on mainnet (D30, D57) */
export const paceMinutesPerBlock: Record<
    string,
    { fastest: number; slowest: number }
> = {
    [BTC]: { fastest: 3, slowest: 20 },
    [SHA256]: { fastest: 4, slowest: 20 },
};
/** Both chains aim at this many minutes a block */
export const usualMinutesPerBlock = 10;

/** D66 (Dec 12): at least this long to claim, at the fastest pace */
export const minClaimWindowMinutes = 30;
/**
 * The refund opens within this long, at the usual pace. D66 (Dec 12) had 48
 * hours at the slowest pace. Review finding H1 (Dec 18): the provider now
 * sizes the user's leg so that it outlasts its own even when the BLAKE2b
 * chain runs ten times faster or slower, which comes to about 360 BLAKE2b
 * blocks or 450 SHA-256 blocks, two and a half to three days at the usual
 * pace. Four days is the most this page accepts.
 */
export const maxRefundWaitHours = 96;
/**
 * Blocks that must be left before the provider's timeout to claim. Review
 * finding M4 (Dec 18): it was 2, which at the BLAKE2b chain's fastest pace
 * is six minutes, and a claim still unconfirmed at the timeout can be
 * answered with the provider's refund.
 */
export const minBlocksLeftToClaim = 4;
/**
 * Confirmations of the provider's lockup on the user's own node before the
 * page claims (M4): two on the BLAKE2b chain, whose hashrate is small enough
 * for a one-block reorganisation to be a real risk, one on the SHA-256 chain.
 */
export const lockupConfirmations: Record<string, number> = {
    [BTC]: 2,
    [SHA256]: 1,
};
export const confirmationsNeeded = (asset: string): number =>
    lockupConfirmations[asset] ?? 2;

/**
 * Confirmations of the user's own payment before the provider locks: two on
 * both chains since the second reviewer's finding H (the operator, Dec 22;
 * backend lib/blake2b/LockupChecks.ts, lockupConfirmationsNeeded). Shown on
 * the swap's page; the page itself does not count them.
 */
export const paymentConfirmations = 2;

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
        refundHours: (refundBlocks * usualMinutesPerBlock) / 60,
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
            `Your refund would open only after ${limits.refundBlocks} ${getAssetLabel(swap.assetSend)} blocks, about ${Math.round(limits.refundHours)} hours at the usual pace. This page accepts at most ${maxRefundWaitHours} hours.`,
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
        checkChainSwapTimeLimits(
            swap,
            await fetchHeights([swap.assetSend, swap.assetReceive]),
        );
    } catch (e) {
        if (enforcesTimeLimits()) {
            if (e instanceof SwapCheckWait) {
                throw new SwapCheckWait(
                    `${e.message} No new swap is started until both of your nodes answer and are in sync.`,
                );
            }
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
        return `The provider locked ${lockedAmount} ${smallUnitName(asset)}, less than the ${promisedAmount} it promised. Not claiming.`;
    }
    if (blocksLeft < minBlocksLeftToClaim) {
        return `Only ${Math.max(blocksLeft, 0)} ${getAssetLabel(asset)} block(s) are left before the provider can take its lockup back, too few for a claim to confirm safely. Not claiming: your secret stays unrevealed. Once this swap has expired, in a few blocks, this page offers the refund of your payment.`;
    }
    return undefined;
};

/**
 * B4 (D67): what the own node says about the provider's lockup output, as
 * the page worked it out from the transaction it was given. `wait` when the
 * node does not show it in a block yet; `refuse` when what the node shows is
 * not what this swap was promised; undefined when the page may claim.
 */
export const ownNodeLockupProblem = ({
    asset,
    output,
    script,
    promisedAmount,
}: {
    asset: string;
    output:
        | Pick<OwnNodeOutput, "value" | "scriptPubKey" | "confirmations">
        | undefined;
    /** hex, of the swap's lockup address */
    script: string;
    promisedAmount: number;
}):
    | {
          kind: "wait" | "refuse";
          message: string;
          /** Set when the wait is for confirmations and nothing else */
          progress?: { confirmations: number; needed: number };
      }
    | undefined => {
    const needed = confirmationsNeeded(asset);
    if (output === undefined || output.confirmations < 1) {
        return {
            kind: "wait",
            message: `Your ${getAssetLabel(asset)} node does not show the provider's lockup in a block yet. The page claims as soon as it does.`,
            progress: { confirmations: 0, needed },
        };
    }
    if (output.confirmations < needed) {
        return {
            kind: "wait",
            message: `The provider's lockup has ${output.confirmations} of the ${needed} confirmations this page waits for on ${getAssetLabel(asset)}. It claims as soon as they are there.`,
            progress: { confirmations: output.confirmations, needed },
        };
    }
    if (output.scriptPubKey.toLowerCase() !== script.toLowerCase()) {
        return {
            kind: "refuse",
            message: `On your ${getAssetLabel(asset)} node, the provider's lockup does not pay this swap's address. Not claiming.`,
        };
    }
    if (promisedAmount > 0 && output.value < promisedAmount) {
        return {
            kind: "refuse",
            message: `On your ${getAssetLabel(asset)} node, the provider's lockup holds ${output.value} ${smallUnitName(asset)}, less than the ${promisedAmount} it promised. Not claiming.`,
        };
    }
    return undefined;
};

/**
 * Before the page claims: the provider's lockup, given as the transaction
 * the claim would spend, pays what was promised with enough blocks left,
 * and (B4) the own node shows that very output in a block. Throws a
 * SwapCheckError otherwise; a SwapCheckWait when it may pass later.
 */
export const assertProviderLockupClaimable = async (
    swap: ChainSwap,
    lockupTxHex: string,
): Promise<void> => {
    const asset = swap.assetReceive;
    const heights = await fetchHeights([asset]);
    const blocksLeft =
        swap.claimDetails.timeoutBlockHeight - heightOf(heights, asset);

    const transaction = getTransaction().fromHex(lockupTxHex) as BtcTransaction;
    const script = decodeAddress(asset, swap.claimDetails.lockupAddress).script;
    const output = findOutputByScript(transaction, script);
    const lockedAmount =
        output === undefined
            ? undefined
            : await getOutputAmount(output as never);

    const problem = providerLockupProblem({
        asset,
        blocksLeft,
        lockedAmount,
        promisedAmount: swap.claimDetails.amount,
    });
    if (problem !== undefined) {
        throw new SwapCheckError(problem);
    }

    if (!hasOwnNode(asset)) {
        return;
    }

    // The transaction's ID is worked out here from its bytes, not taken
    // from the provider; the node is asked for confirmed outputs only
    const [vout] = findOutputIndexesByScript(transaction, script);
    let onNode: OwnNodeOutput | undefined;
    try {
        onNode = await getOwnNodeOutput(asset, transaction.id, vout);
    } catch (e) {
        throw e instanceof OwnNodeError ? new SwapCheckWait(e.message) : e;
    }

    const nodeProblem = ownNodeLockupProblem({
        asset,
        output: onNode,
        script: hex.encode(script),
        promisedAmount: swap.claimDetails.amount,
    });
    if (nodeProblem !== undefined) {
        if (nodeProblem.progress !== undefined) {
            throw new SwapCheckProgress(
                nodeProblem.message,
                nodeProblem.progress.confirmations,
                nodeProblem.progress.needed,
            );
        }
        throw nodeProblem.kind === "wait"
            ? new SwapCheckWait(nodeProblem.message)
            : new SwapCheckError(nodeProblem.message);
    }
};

/** The most a claim may pay beyond what the swap set aside: 2% of it */
export const maxExtraClaimFeeShare = 0.02;

/**
 * Review finding M1 (Dec 18): what the claim of the provider's lockup has
 * to pay, by the user's own node. Without own nodes (never on mainnet,
 * where fetchHeights refuses first) there are no terms and the fee is what
 * the swap set aside.
 *
 * Third review, P4 (Dec 20): a node that answers but has no fee rate to give
 * (just restarted, say) used to make the claim wait, at worst until the
 * swap's time limit. Its lowest accepted rate is used then. The claim always
 * pays at least what the swap set aside, so this is the higher of the two.
 */
export const claimFeeTerms = async (
    swap: Pick<ChainSwap, "assetReceive" | "receiveAmount">,
): Promise<{ feePerVbyte: number; maxExtraFee: number } | undefined> => {
    const asset = swap.assetReceive;
    if (!hasOwnNode(asset)) {
        if (config.network === "mainnet") {
            throw new SwapCheckError(
                `This page is not set up with its own ${getAssetLabel(asset)} node, so it cannot tell what the claim has to pay in fees. On mainnet it does not claim on the provider's word.`,
            );
        }
        return undefined;
    }

    const maxExtraFee = Math.floor(swap.receiveAmount * maxExtraClaimFeeShare);
    try {
        return { feePerVbyte: await getOwnNodeFeeRate(asset), maxExtraFee };
    } catch (e) {
        if (e instanceof OwnNodeError && e.minimumFeeRate !== undefined) {
            log.warn(
                `The ${getAssetLabel(asset)} node gave no fee rate; claiming at what the swap set aside, or at the node's minimum of ${e.minimumFeeRate} sat/vB if that is more`,
            );
            return { feePerVbyte: e.minimumFeeRate, maxExtraFee };
        }
        throw e instanceof OwnNodeError ? new SwapCheckWait(e.message) : e;
    }
};

/** The words for a claim whose fee is beyond the limit: the page waits */
export const claimFeeTooHighMessage = (
    asset: string,
    extraFee: number,
    maxExtraFee: number,
): string =>
    `Fees on the ${getAssetLabel(asset)} chain are high right now: claiming would cost ${extraFee} ${smallUnitName(asset)} more than this swap set aside, and this page pays at most ${maxExtraFee} ${smallUnitName(asset)} (2%) more. Nothing has been given to the provider. The page tries again by itself; if fees stay this high until the swap's time limit, you get your payment back by refund.`;

/**
 * The heights of the given coins' chains: from the install's own nodes
 * (B4), or from the provider's API where no own nodes are set up.
 */
const fetchHeights = async (assets: string[]): Promise<ChainHeights> => {
    const chains = Array.from(new Set(assets));
    if (chains.every(hasOwnNode)) {
        try {
            const heights = await Promise.all(
                chains.map((asset) => getOwnNodeHeight(asset)),
            );
            return Object.fromEntries(
                chains.map((asset, i) => [asset, heights[i]]),
            );
        } catch (e) {
            throw e instanceof OwnNodeError ? new SwapCheckWait(e.message) : e;
        }
    }

    // Review finding L10 (Dec 18): without own nodes the heights, and with
    // them every time limit, would be the provider's word. On mainnet the
    // page does not go on that.
    if (config.network === "mainnet") {
        throw new SwapCheckError(
            "This page is not set up with its own nodes for both chains, so it cannot check this swap's time limits itself. On mainnet it does not take them from the provider.",
        );
    }

    try {
        return await getChainHeights();
    } catch (e) {
        log.warn("Could not read the chain heights:", e);
        throw new SwapCheckError(
            "The current block heights could not be read, so this swap's time limits cannot be checked. Reload the page to try again.",
        );
    }
};
