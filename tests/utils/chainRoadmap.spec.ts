import { BTC, SHA256 } from "../../src/consts/Assets";
import {
    swapStatusFailed,
    swapStatusPending,
    swapStatusSuccess,
} from "../../src/consts/SwapStatus";
import i18n from "../../src/i18n/i18n";
import { roadmapOf, roadmapStepCount } from "../../src/utils/chainRoadmap";
import { readableReason } from "../../src/utils/failureReason";

// Dec 22: the steps of a chain swap, ticked as they are done

const spamcoinToBtc = { assetSend: SHA256, assetReceive: BTC };
const btcToSpamcoin = { assetSend: BTC, assetReceive: SHA256 };
const idle = { claiming: false, arrived: false };

const states = (steps: ReturnType<typeof roadmapOf>) =>
    steps?.map((step) => step.state[0]).join("");

describe("roadmapOf", () => {
    test("eight steps, the first two done before the swap's page shows", () => {
        const steps = roadmapOf(
            spamcoinToBtc,
            swapStatusPending.SwapCreated,
            idle,
        );
        expect(steps).toHaveLength(roadmapStepCount);
        expect(states(steps)).toEqual("ddnlllll");
        expect(steps?.[2].key).toEqual("roadmap_send");
    });

    test.each([
        [swapStatusPending.TransactionMempool, "dddnllll"],
        [swapStatusPending.TransactionConfirmed, "ddddnlll"],
        [swapStatusPending.TransactionServerMempool, "dddddnll"],
        [swapStatusPending.TransactionServerConfirmed, "dddddnll"],
    ])("%s", (status, expected) => {
        const steps = roadmapOf(spamcoinToBtc, status, idle);
        expect(states(steps)).toEqual(expected);
        expect(steps?.[2].key).toEqual("roadmap_sent");
    });

    test("claiming, claim sent, received", () => {
        const locked = swapStatusPending.TransactionServerConfirmed;
        expect(
            states(
                roadmapOf(spamcoinToBtc, locked, { ...idle, claiming: true }),
            ),
        ).toEqual("ddddddnl");

        const claimed = { ...spamcoinToBtc, claimTx: "aa" };
        expect(states(roadmapOf(claimed, locked, idle))).toEqual("dddddddn");
        expect(
            states(
                roadmapOf(claimed, swapStatusSuccess.TransactionClaimed, {
                    ...idle,
                    arrived: true,
                }),
            ),
        ).toEqual("dddddddd");
    });

    test("two confirmations of the lockup are counted; one is said to be enough", () => {
        const locked = swapStatusPending.TransactionServerConfirmed;
        expect(
            roadmapOf(spamcoinToBtc, locked, { ...idle, confirmations: 1 })?.[5]
                .note,
        ).toEqual({
            key: "roadmap_locked_note",
            params: { have: 1, needed: 2 },
        });
        expect(roadmapOf(btcToSpamcoin, locked, idle)?.[5].note).toEqual({
            key: "roadmap_locked_note_one",
        });
        // Dec 23: a count not known is not shown as 0
        expect(roadmapOf(spamcoinToBtc, locked, idle)?.[5].note).toEqual({
            key: "roadmap_locked_note_unknown",
            params: { needed: 2 },
        });
        // A payment on the BLAKE2b chain: SwapSha waits for the second
        expect(
            roadmapOf(
                btcToSpamcoin,
                swapStatusPending.TransactionConfirmed,
                idle,
            )?.[4].note,
        ).toEqual({ key: "roadmap_checked_note_more", params: { n: 2 } });
    });

    test("only the current step carries a note, and every text exists", () => {
        const steps = roadmapOf(
            spamcoinToBtc,
            swapStatusPending.TransactionMempool,
            idle,
        )!;
        expect(steps.filter((step) => step.note !== undefined)).toHaveLength(1);
        for (const step of steps) {
            for (const key of [step.key, step.note?.key]) {
                if (key !== undefined) {
                    expect(i18n.en[key as keyof typeof i18n.en]).toBeDefined();
                }
            }
        }
    });

    test("a refused or expired swap has no roadmap", () => {
        for (const status of [
            swapStatusFailed.SwapExpired,
            swapStatusFailed.TransactionLockupFailed,
            undefined,
        ]) {
            expect(roadmapOf(spamcoinToBtc, status, idle)).toBeUndefined();
        }
    });
});

describe("readableReason", () => {
    test("the provider's symbols become the coins' names", () => {
        expect(
            readableReason(
                "CHAIN_PACE: the last 12 BTC blocks came 20.2 minutes apart",
            ),
        ).toEqual(
            "CHAIN_PACE: the last 12 Bitcoin (BLAKE2b) blocks came 20.2 minutes apart",
        );
        expect(readableReason("the SHA256 node")).toEqual(
            "the Spamcoin (SHA-256) node",
        );
        expect(readableReason("")).toEqual("");
    });
});
