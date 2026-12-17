import { describe, expect, test } from "vitest";

import {
    type AskCoin,
    type CoinCheckState,
    checkCoin,
    checkCoins,
    coinPollMs,
    coinWaitMs,
    looksLikeAddress,
    maxCoins,
    verdictOf,
    worthAgain,
} from "../../src/utils/coinCheck";

// SwapSha D78: Spamcoin is checked before a swap is made

const proven: CoinCheckState = { state: "proven", reason: "why" };
const tooLong: CoinCheckState = {
    state: "unproven",
    why: "too-long",
    reason: "history too long to check",
};
const checking = (transactions: number): CoinCheckState => ({
    state: "checking",
    transactions,
    waiting: 0,
});

const coin = (txid: string, value = 1_000) => ({ txid, vout: 0, value });

// Answers in order, per coin
const provider = (answers: Record<string, (CoinCheckState | undefined)[]>) => {
    const asked: string[] = [];
    const ask: AskCoin = (txid, vout) => {
        asked.push(`${txid}:${vout}`);
        const list = answers[txid];
        return Promise.resolve(list.length > 1 ? list.shift() : list[0]);
    };
    return { ask, asked };
};

const noWait = () => Promise.resolve();

describe("coinCheck (D78)", () => {
    test("asks until the provider has an answer, and passes the progress on", async () => {
        const { ask, asked } = provider({
            a: [checking(0), checking(12), proven],
        });
        const seen: number[] = [];
        const waits: number[] = [];

        const result = await checkCoin(
            ask,
            coin("a"),
            (state) => {
                if (state.state === "checking") {
                    seen.push(state.transactions);
                }
            },
            (ms) => {
                waits.push(ms);
                return Promise.resolve();
            },
        );

        expect(result).toEqual(proven);
        expect(asked).toEqual(["a:0", "a:0", "a:0"]);
        expect(seen).toEqual([0, 12]);
        expect(waits).toEqual([coinPollMs, coinPollMs]);
    });

    test("asks again when the provider has too many checks waiting", async () => {
        const { ask, asked } = provider({ a: [undefined, undefined, tooLong] });
        expect(await checkCoin(ask, coin("a"), undefined, noWait)).toEqual(
            tooLong,
        );
        expect(asked.length).toEqual(3);
    });

    test("gives up on a check that never ends, as not proven", async () => {
        let now = 0;
        const { ask } = provider({ a: [checking(1)] });
        const result = await checkCoin(
            ask,
            coin("a"),
            undefined,
            () => {
                now += 60_000;
                return Promise.resolve();
            },
            () => now,
        );
        expect(result).toEqual({
            state: "unproven",
            why: "busy",
            reason: "the check took too long",
        });
        expect(now).toBeGreaterThan(coinWaitMs);
    });

    test("checks an address's coins one after another, largest first", async () => {
        const { ask, asked } = provider({
            small: [proven],
            big: [checking(3), tooLong],
            mid: [proven],
        });
        const progress: string[] = [];

        const checked = await checkCoins(
            ask,
            [coin("small", 10), coin("big", 900), coin("mid", 50)],
            (done, of, state) =>
                progress.push(
                    `${done}/${of}${state?.state === "checking" ? ` ${state.transactions}` : ""}`,
                ),
            noWait,
        );

        expect(asked).toEqual(["big:0", "big:0", "mid:0", "small:0"]);
        expect(checked.coins.map((c) => [c.txid, c.result.state])).toEqual([
            ["big", "unproven"],
            ["mid", "proven"],
            ["small", "proven"],
        ]);
        expect(checked.skipped).toEqual(0);
        expect(progress).toEqual(["0/3", "0/3 3", "1/3", "2/3", "3/3"]);
    });

    test("leaves a wallet's smallest coins out past the limit, and says how many", async () => {
        const many = Array.from({ length: maxCoins + 4 }, (_, i) =>
            coin(`c${i}`, i + 1),
        );
        const answers = Object.fromEntries(many.map((c) => [c.txid, [proven]]));
        const { ask, asked } = provider(answers);

        const checked = await checkCoins(ask, many, undefined, noWait);

        expect(asked.length).toEqual(maxCoins);
        expect(checked.skipped).toEqual(4);
        // The largest were the ones checked
        expect(checked.coins[0].txid).toEqual(`c${maxCoins + 3}`);
        // Proven as they are, a coin left out may still fail
        expect(verdictOf(checked)).toEqual("some");
    });

    test.each([
        [[], 0, "empty"],
        [[proven, proven], 0, "all"],
        [[proven, tooLong], 0, "some"],
        [[tooLong, tooLong], 0, "none"],
        [[tooLong], 3, "none"],
        [[proven], 1, "some"],
    ] as const)("adds the checks up", (results, skipped, verdict) => {
        expect(
            verdictOf({
                coins: results.map((result, i) => ({
                    ...coin(`c${i}`),
                    result: result as never,
                })),
                skipped,
            }),
        ).toEqual(verdict);
    });

    test("a check that gave way or broke is worth making again; a verdict is not", () => {
        expect(worthAgain(proven as never)).toEqual(false);
        expect(worthAgain(tooLong as never)).toEqual(false);
        expect(
            worthAgain({ state: "unproven", why: "shared", reason: "" }),
        ).toEqual(false);
        expect(
            worthAgain({ state: "unproven", why: "busy", reason: "" }),
        ).toEqual(true);
        expect(
            worthAgain({ state: "unproven", why: "error", reason: "" }),
        ).toEqual(true);
    });

    test("takes only what can be an address", () => {
        expect(
            looksLikeAddress("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"),
        ).toEqual(true);
        expect(looksLikeAddress("1BoatSLRHtKNngkdXEeobR76b53LETtpyT")).toEqual(
            true,
        );
        expect(looksLikeAddress("")).toEqual(false);
        expect(looksLikeAddress("bc1q short")).toEqual(false);
        expect(looksLikeAddress("addr)#x")).toEqual(false);
    });
});
