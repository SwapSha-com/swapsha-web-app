import { BTC, SHA256 } from "../../src/consts/Assets";
import { swapStatusPending } from "../../src/consts/SwapStatus";
import i18n from "../../src/i18n/i18n";
import { chainStageCount, chainStageOf } from "../../src/utils/chainStage";

// Dec 21: each stage of a chain swap has its own words

describe("chainStageOf", () => {
    const spamcoinToBtc = { assetSend: SHA256, assetReceive: BTC };
    const btcToSpamcoin = { assetSend: BTC, assetReceive: SHA256 };

    test("the stages are steps 4 to 6 of the roadmap's eight", () => {
        expect(chainStageCount).toEqual(8);
        const steps = [
            swapStatusPending.TransactionMempool,
            swapStatusPending.TransactionConfirmed,
            swapStatusPending.TransactionServerMempool,
            swapStatusPending.TransactionServerConfirmed,
        ].map((status) => chainStageOf(spamcoinToBtc, status)?.step);
        expect(steps).toEqual([4, 5, 6, 6]);
    });

    test("the user's payment and the provider's lockup are told apart", () => {
        const paid = chainStageOf(
            spamcoinToBtc,
            swapStatusPending.TransactionMempool,
        );
        const locked = chainStageOf(
            spamcoinToBtc,
            swapStatusPending.TransactionServerMempool,
        );

        expect(paid?.title).not.toEqual(locked?.title);
        // The payment is on the chain paid on, the lockup on the other
        expect(paid?.lines[0].params).toEqual({ chain: "Spamcoin (SHA-256)" });
        expect(locked?.lines[0].params).toEqual({
            chain: "Bitcoin (BLAKE2b)",
            n: 2,
        });
        expect(paid?.showsProgress).toEqual(false);
        expect(locked?.showsProgress).toEqual(true);
    });

    test("the confirmations named are the ones the page and the provider wait for", () => {
        // Received on the SHA-256 chain: one confirmation of the lockup
        expect(
            chainStageOf(
                btcToSpamcoin,
                swapStatusPending.TransactionServerMempool,
            )?.lines[0],
        ).toEqual({
            key: "chain_locked_sub_one",
            params: { chain: "Spamcoin (SHA-256)" },
        });

        // Paid on the BLAKE2b chain: the provider waits for a second one
        const paidInBtc = chainStageOf(
            btcToSpamcoin,
            swapStatusPending.TransactionConfirmed,
        );
        expect(paidInBtc?.lines.map((line) => line.key)).toEqual([
            "chain_paid_confirmed_sub",
            "chain_paid_confirmed_more",
        ]);
        expect(paidInBtc?.lines[1].params).toEqual({ n: 2 });

        // Paid in Spamcoin: two as well since Dec 22 (finding H)
        const paidInSpamcoin = chainStageOf(
            spamcoinToBtc,
            swapStatusPending.TransactionConfirmed,
        );
        expect(paidInSpamcoin?.lines.map((line) => line.key)).toEqual([
            "chain_paid_confirmed_sub",
            "chain_paid_confirmed_more",
        ]);
        expect(paidInSpamcoin?.lines[1].params).toEqual({ n: 2 });
    });

    test("every stage's words exist", () => {
        for (const status of [
            swapStatusPending.TransactionMempool,
            swapStatusPending.TransactionConfirmed,
            swapStatusPending.TransactionServerMempool,
            swapStatusPending.TransactionServerConfirmed,
        ]) {
            const stage = chainStageOf(btcToSpamcoin, status)!;
            const keys = [stage.title, ...stage.lines.map((line) => line.key)];
            for (const key of keys) {
                expect(i18n.en[key as keyof typeof i18n.en], key).toBeDefined();
            }
        }
    });

    test("other statuses have no stage", () => {
        for (const status of [
            undefined,
            swapStatusPending.SwapCreated,
            "transaction.claimed",
            "swap.expired",
        ]) {
            expect(chainStageOf(spamcoinToBtc, status)).toBeUndefined();
        }
    });
});
