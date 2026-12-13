import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
    formatMarketRate,
    getMarketRate,
    marketRateSources,
    pairsNeedRefresh,
    parseMarketRate,
} from "../../src/utils/marketRate";

// SwapSha D69 to D74: what the provider's /v2/rate says about its rate

const market = {
    mode: "market",
    pair: "BTC/SHA256",
    source: "xbt.live",
    sourceUrl: "https://example.org/not-used",
    state: "fresh",
    newSwaps: true,
    rate: 0.0027304882312507456,
    marketRate: 0.0027304882312507456,
    market: "NonKYC XBT/USDT",
    ageSeconds: 4,
};

describe("parseMarketRate", () => {
    test("keeps what the page shows", () => {
        expect(parseMarketRate(market)).toEqual({
            mode: "market",
            state: "fresh",
            rate: 0.0027304882312507456,
            source: "xbt.live",
            newSwaps: true,
        });
    });

    test("reads a provider with a rate from its configuration", () => {
        expect(parseMarketRate({ mode: "fixed" })).toEqual({
            mode: "fixed",
            rate: undefined,
            state: undefined,
            source: undefined,
            newSwaps: undefined,
        });
    });

    test("reads paused swaps and the operator's rate", () => {
        expect(
            parseMarketRate({
                ...market,
                state: "stale",
                newSwaps: false,
                reason: "New swaps are paused",
            }),
        ).toMatchObject({ mode: "market", state: "stale", newSwaps: false });

        expect(
            parseMarketRate({ ...market, mode: "operator", rate: 1.25 }),
        ).toMatchObject({ mode: "operator", rate: 1.25 });
    });

    test.each([
        ["nothing", null],
        ["text", "market"],
        ["no mode", { rate: 1 }],
        ["an unknown mode", { mode: "other", rate: 1 }],
    ])("refuses %s", (_name, body) => {
        expect(parseMarketRate(body)).toBeUndefined();
    });

    test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, "1.25", null])(
        "shows no rate for %s",
        (rate) => {
            expect(parseMarketRate({ mode: "market", rate })?.rate).toBe(
                undefined,
            );
        },
    );
});

describe("getMarketRate", () => {
    const fetchMock =
        vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
    const answer = (status: number, body: string) =>
        Promise.resolve(new Response(body, { status }));

    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    test("asks the provider's /v2/rate", async () => {
        fetchMock.mockReturnValue(answer(200, JSON.stringify(market)));

        await expect(getMarketRate()).resolves.toMatchObject({
            mode: "market",
            rate: 0.0027304882312507456,
        });

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][0]).toMatch(/\/v2\/rate$/);
    });

    test("says nothing for a provider without the address", async () => {
        fetchMock.mockReturnValue(answer(404, "not found"));
        await expect(getMarketRate()).resolves.toBeUndefined();
    });

    test("says nothing when the provider does not answer", async () => {
        fetchMock.mockRejectedValue(new Error("offline"));
        await expect(getMarketRate()).resolves.toBeUndefined();
    });

    test("says nothing for an answer that is not JSON", async () => {
        fetchMock.mockReturnValue(answer(200, "<html>"));
        await expect(getMarketRate()).resolves.toBeUndefined();
    });
});

describe("formatMarketRate", () => {
    test.each([
        [0.0027304882312507456, "0.00273049"],
        [0.0027924757966479234, "0.00279248"],
        [0.5, "0.5"],
        [1, "1"],
        [1.25, "1.25"],
        [366.2349, "366.235"],
        [123456.789, "123457"],
        [0.00000027304, "0.00000027304"],
    ])("writes %d as %s", (rate, text) => {
        expect(formatMarketRate(rate)).toEqual(text);
    });

    test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
        "writes nothing for %s",
        (rate) => {
            expect(formatMarketRate(rate)).toEqual("");
        },
    );
});

describe("marketRateSources", () => {
    test("links xbt.live to its own address", () => {
        expect(marketRateSources["xbt.live"]).toEqual("https://xbt.live/");
        expect(Object.keys(marketRateSources)).toEqual(["xbt.live"]);
    });
});

describe("pairsNeedRefresh", () => {
    const fresh = { mode: "market", rate: 0.00273, newSwaps: true } as const;

    test("reads the pairs when the page first hears of a market rate", () => {
        expect(pairsNeedRefresh(undefined, fresh)).toBe(true);
    });

    test("leaves the pairs alone while nothing changed", () => {
        expect(pairsNeedRefresh(fresh, { ...fresh })).toBe(false);
    });

    test("reads them again when the rate moved", () => {
        expect(pairsNeedRefresh(fresh, { ...fresh, rate: 0.00274 })).toBe(true);
    });

    test("reads them again when new swaps stop or start", () => {
        expect(pairsNeedRefresh(fresh, { ...fresh, newSwaps: false })).toBe(
            true,
        );
        expect(pairsNeedRefresh({ ...fresh, newSwaps: false }, fresh)).toBe(
            true,
        );
    });

    test("reads them again when the operator's rate begins or ends", () => {
        expect(
            pairsNeedRefresh(fresh, { ...fresh, mode: "operator", rate: 1.25 }),
        ).toBe(true);
        expect(pairsNeedRefresh({ mode: "operator", rate: 1.25 }, fresh)).toBe(
            true,
        );
    });

    test("never for a rate from the configuration, or no answer", () => {
        expect(pairsNeedRefresh(undefined, { mode: "fixed" })).toBe(false);
        expect(pairsNeedRefresh(fresh, { mode: "fixed" })).toBe(false);
        expect(pairsNeedRefresh(fresh, undefined)).toBe(false);
        expect(pairsNeedRefresh(undefined, undefined)).toBe(false);
    });
});
