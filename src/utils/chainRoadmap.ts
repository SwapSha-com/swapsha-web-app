import { getAssetLabel } from "../consts/Assets";
import { swapStatusPending, swapStatusSuccess } from "../consts/SwapStatus";
import type { DictKey } from "../i18n/i18n";
import { confirmationsNeeded, paymentConfirmations } from "./swapChecks";
import type { ChainSwap } from "./swapCreator";

// Dec 22 (the operator, after two testers' notes): the whole of a chain swap
// as a list of steps beside the current one, each ticked as it is done. The
// list is worked out from the swap and its status alone, so it can be tested
// without a page.

export const roadmapStepCount = 8;

export type RoadmapLine = {
    key: DictKey;
    params?: Record<string, string | number>;
};

export type RoadmapStep = RoadmapLine & {
    n: number;
    state: "done" | "now" | "later";
    note?: RoadmapLine;
};

export type RoadmapInput = {
    /** The page is sending the claim right now */
    claiming: boolean;
    /** The claim has its first confirmation (or cannot be watched) */
    arrived: boolean;
    /** Confirmations of the provider's lockup seen so far, when known */
    confirmations?: number;
};

/** The step being waited for, 9 when all are done; undefined: no roadmap */
export const currentRoadmapStep = (
    swap: Pick<ChainSwap, "claimTx">,
    status: string | undefined,
    input: RoadmapInput,
): number | undefined => {
    const claimed =
        swap.claimTx !== undefined ||
        status === swapStatusSuccess.TransactionClaimed ||
        status === swapStatusPending.TransactionClaimPending;
    if (claimed) {
        return input.arrived ? roadmapStepCount + 1 : roadmapStepCount;
    }
    if (input.claiming) {
        return 7;
    }
    switch (status) {
        case swapStatusPending.SwapCreated:
            return 3;
        case swapStatusPending.TransactionMempool:
            return 4;
        case swapStatusPending.TransactionConfirmed:
            return 5;
        case swapStatusPending.TransactionServerMempool:
        case swapStatusPending.TransactionServerConfirmed:
            return 6;
        default:
            // Refused, expired, refunded: those pages speak for themselves
            return undefined;
    }
};

export const roadmapOf = (
    swap: Pick<ChainSwap, "assetSend" | "assetReceive" | "claimTx">,
    status: string | undefined,
    input: RoadmapInput,
): RoadmapStep[] | undefined => {
    const current = currentRoadmapStep(swap, status, input);
    if (current === undefined) {
        return undefined;
    }

    const paid = paymentConfirmations;
    const locked = confirmationsNeeded(swap.assetReceive);
    const coin = getAssetLabel(swap.assetSend);

    const notes: Record<number, RoadmapLine> = {
        3: { key: "roadmap_send_note" },
        4: { key: "roadmap_paid_note" },
        5:
            paid > 1
                ? { key: "roadmap_checked_note_more", params: { n: paid } }
                : { key: "roadmap_checked_note" },
        // Dec 23: with the count not known (the page has not asked the node
        // yet, or the last answer was not a count), no number is shown
        6:
            locked <= 1
                ? { key: "roadmap_locked_note_one" }
                : input.confirmations === undefined
                  ? {
                        key: "roadmap_locked_note_unknown",
                        params: { needed: locked },
                    }
                  : {
                        key: "roadmap_locked_note",
                        params: {
                            have: Math.min(input.confirmations, locked),
                            needed: locked,
                        },
                    },
        7: { key: "roadmap_claim_note" },
        8: { key: "roadmap_received_note" },
    };

    const lines: RoadmapLine[] = [
        { key: "roadmap_key" },
        { key: "roadmap_file" },
        current === 3
            ? { key: "roadmap_send", params: { coin } }
            : { key: "roadmap_sent", params: { coin } },
        { key: "roadmap_paid" },
        { key: "roadmap_checked" },
        { key: "roadmap_locked" },
        { key: "roadmap_claim" },
        { key: "roadmap_received" },
    ];

    return lines.map((line, index) => {
        const n = index + 1;
        const state = n < current ? "done" : n === current ? "now" : "later";
        return {
            ...line,
            n,
            state,
            ...(state === "now" && notes[n] !== undefined
                ? { note: notes[n] }
                : {}),
        };
    });
};
