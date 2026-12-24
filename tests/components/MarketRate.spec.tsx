import { render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MarketRate, {
    MarketRateNotices,
    MarketRateRows,
    createMarketRate,
} from "../../src/components/MarketRate";
import type { MarketRateInfo } from "../../src/utils/marketRate";

// SwapSha D69 to D74: the rate line under the amounts

const { fetchPairs } = vi.hoisted(() => ({
    fetchPairs: vi.fn<() => Promise<void>>(),
}));

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string, values?: Record<string, unknown>) =>
            values === undefined ? key : `${key} ${JSON.stringify(values)}`,
        fetchPairs,
    }),
}));

// The provider's /v2/rate, answered here
const fetchMock =
    vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const provider = (body: unknown, status = 200) => {
    fetchMock.mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify(body), { status })),
    );
};

const market: MarketRateInfo = {
    mode: "market",
    state: "fresh",
    rate: 0.0027304882312507456,
    source: "xbt.live",
    newSwaps: true,
};

describe("MarketRate", () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
        fetchPairs.mockReset();
        fetchPairs.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    test("shows the rate and credits xbt.live with a link", async () => {
        provider(market);

        render(() => <MarketRate />);

        const line = await screen.findByTestId("market-rate-line");
        expect(line.textContent).toEqual(
            'market_rate_value {"rate":"0.00273049"}',
        );

        const source = screen.getByTestId("market-rate-source");
        expect(source.textContent).toEqual("xbt.live");
        expect(source.getAttribute("href")).toEqual("https://xbt.live/");
        expect(source.getAttribute("target")).toEqual("_blank");
        expect(source.getAttribute("rel")).toContain("noopener");

        expect(screen.queryByTestId("market-rate-paused")).toBeNull();
        expect(screen.queryByTestId("market-rate-operator")).toBeNull();
    });

    test("keeps the pairs current while the rate follows a market", async () => {
        provider(market);

        render(() => <MarketRate />);

        await screen.findByTestId("market-rate");
        await waitFor(() => expect(fetchPairs).toHaveBeenCalledTimes(1));
    });

    test("asks once when the rate and its notices sit apart", async () => {
        provider({ ...market, state: "stale", newSwaps: false });

        render(() => {
            const info = createMarketRate();
            return (
                <>
                    <MarketRateNotices info={info} />
                    <p>between</p>
                    <MarketRateRows info={info} />
                </>
            );
        });

        await screen.findByTestId("market-rate-paused");
        expect(screen.getByTestId("market-rate-line")).not.toBeNull();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test("links only to an address the page knows", async () => {
        provider({ ...market, source: "other.example" });

        render(() => <MarketRate />);

        await screen.findByTestId("market-rate-line");
        expect(screen.queryByTestId("market-rate-source")).toBeNull();
    });

    test("says so when new swaps wait for a first price", async () => {
        provider({
            mode: "market",
            state: "none",
            source: "xbt.live",
            newSwaps: false,
        });

        render(() => <MarketRate />);

        const paused = await screen.findByTestId("market-rate-paused");
        expect(paused.textContent).toEqual("market_rate_waiting");
        expect(screen.queryByTestId("market-rate-line")).toBeNull();
    });

    // Third review, P6 (Dec 20)
    test("says so while a price that jumped is held back", async () => {
        provider({
            ...market,
            newSwaps: false,
            held: { rate: 0.005, percent: 25, seconds: 30, holdSeconds: 150 },
        });

        render(() => <MarketRate />);

        const paused = await screen.findByTestId("market-rate-paused");
        expect(paused.textContent).toEqual("market_rate_held");
    });

    test("says so when the price is too old", async () => {
        provider({
            ...market,
            state: "stale",
            newSwaps: false,
        });

        render(() => <MarketRate />);

        const paused = await screen.findByTestId("market-rate-paused");
        expect(paused.textContent).toEqual("market_rate_paused");
        // The last rate is still shown beside it
        expect(screen.getByTestId("market-rate-line")).not.toBeNull();
    });

    test("warns that an operator rate is not the market rate", async () => {
        provider({
            ...market,
            mode: "operator",
            rate: 1.25,
        });

        render(() => <MarketRate />);

        const notice = await screen.findByTestId("market-rate-operator");
        expect(notice.textContent).toEqual("market_rate_operator");
        expect(screen.getByTestId("market-rate-line").textContent).toEqual(
            'market_rate_value {"rate":"1.25"}',
        );
        // No credit to a source the rate did not come from
        expect(screen.queryByTestId("market-rate-source")).toBeNull();
    });

    test("shows nothing for a rate from the configuration", async () => {
        provider({ mode: "fixed" });

        render(() => <MarketRate />);

        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
        expect(screen.queryByTestId("market-rate")).toBeNull();
        expect(fetchPairs).not.toHaveBeenCalled();
    });

    test("shows nothing when the provider has no such address", async () => {
        provider({ error: "not found" }, 404);

        render(() => <MarketRate />);

        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
        expect(screen.queryByTestId("market-rate")).toBeNull();
        expect(fetchPairs).not.toHaveBeenCalled();
    });
});
