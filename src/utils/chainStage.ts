import { getAssetLabel } from "../consts/Assets";
import { swapStatusPending } from "../consts/SwapStatus";
import type { DictKey } from "../i18n/i18n";
import { confirmationsNeeded, paymentConfirmations } from "./swapChecks";
import type { ChainSwap } from "./swapCreator";

// A tester, Dec 21: the swap's page said "Transaction is in mempool" for
// his payment and again for the provider's lockup, so it looked stuck after
// his payment had confirmed. Upstream shows one text for both. A chain swap
// has four stages; each gets its own words and its place in the row.

/**
 * The steps of the roadmap beside it (utils/chainRoadmap.ts): the rescue key
 * and the rescue file are 1 and 2, paying is 3; the stages here are 4 to 6,
 * the claim is 7 and its first confirmation 8.
 */
export const chainStageCount = 8;
export const chainClaimStep = 7;

export type ChainStageLine = {
    key: DictKey;
    params?: Record<string, string | number>;
};

export type ChainStage = {
    step: number;
    title: DictKey;
    lines: ChainStageLine[];
    /** The provider's lockup's confirmations are what is waited for */
    showsProgress: boolean;
};

export const chainStageOf = (
    swap: Pick<ChainSwap, "assetSend" | "assetReceive">,
    status: string | undefined,
): ChainStage | undefined => {
    switch (status) {
        case swapStatusPending.TransactionMempool:
            return {
                step: 4,
                title: "chain_paid_mempool",
                lines: [
                    {
                        key: "chain_paid_mempool_sub",
                        params: { chain: getAssetLabel(swap.assetSend) },
                    },
                ],
                showsProgress: false,
            };

        case swapStatusPending.TransactionConfirmed: {
            const needed = paymentConfirmations;
            const lines: ChainStageLine[] = [
                { key: "chain_paid_confirmed_sub" },
            ];
            if (needed > 1) {
                lines.push({
                    key: "chain_paid_confirmed_more",
                    params: { n: needed },
                });
            }
            return {
                step: 5,
                title: "chain_paid_confirmed",
                lines,
                showsProgress: false,
            };
        }

        case swapStatusPending.TransactionServerMempool:
        case swapStatusPending.TransactionServerConfirmed: {
            const chain = getAssetLabel(swap.assetReceive);
            const needed = confirmationsNeeded(swap.assetReceive);
            return {
                step: 6,
                title: "chain_locked",
                lines: [
                    needed > 1
                        ? {
                              key: "chain_locked_sub",
                              params: { chain, n: needed },
                          }
                        : { key: "chain_locked_sub_one", params: { chain } },
                ],
                showsProgress: true,
            };
        }

        default:
            return undefined;
    }
};

// The user's payment as the status told it, remembered for this tab: once
// the provider has locked, the status names the provider's transaction
const seenPayments = new Map<string, string>();

/**
 * The user's payment of a chain swap, once the page knows its ID: from the
 * status while it names the user's transaction (in the mempool, confirmed),
 * then as remembered (Dec 22: the page had shown none, as a chain swap's
 * stored record has no lockupTx).
 */
export const paymentOf = (
    swap: Pick<ChainSwap, "id" | "assetSend" | "lockupTx">,
    status?: string,
    statusTxId?: string,
): { id: string; asset: string } | undefined => {
    if (
        statusTxId !== undefined &&
        statusTxId !== "" &&
        (status === swapStatusPending.TransactionMempool ||
            status === swapStatusPending.TransactionConfirmed)
    ) {
        seenPayments.set(swap.id, statusTxId);
    }
    const id = swap.lockupTx ?? seenPayments.get(swap.id);
    return id === undefined ? undefined : { id, asset: swap.assetSend };
};
