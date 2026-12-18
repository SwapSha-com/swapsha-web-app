import { render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import PriceAlert, { priceIsStale } from "../../src/components/PriceAlert";
import type { MarketRateInfo } from "../../src/utils/marketRate";

// SwapSha D72: the bar across every page while the price is not updating

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string) => key,
    }),
}));

const fetchMock =
    vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const provider = (body: unknown, status = 200) => {
    fetchMock.mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify(body), { status })),
    );
};

const fresh: MarketRateInfo = {
    mode: "market",
    state: "fresh",
    rate: 0.004,
    source: "xbt.live",
    newSwaps: true,
};

describe("PriceAlert (D72)", () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    test.each([
        [fresh, false],
        // One late answer: the last price is still in use
        [{ ...fresh, state: "fallback" }, false],
        [{ ...fresh, state: "stale", newSwaps: false }, true],
        [{ mode: "market", state: "none", newSwaps: false }, true],
        // The operator's rate being set: a moment's wait, not a stale price
        [{ ...fresh, mode: "operator", newSwaps: false }, false],
        // A provider with a rate written in its configuration
        [{ mode: "fixed" }, false],
        [undefined, false],
    ] as [MarketRateInfo | undefined, boolean][])(
        "knows a price that is too old from one that is not",
        (info, stale) => {
            expect(priceIsStale(info)).toEqual(stale);
        },
    );

    test("shows nothing while the price is fresh", async () => {
        provider(fresh);
        render(() => <PriceAlert />);

        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(screen.queryByTestId("price-alert")).toBeNull();
    });

    test("puts up the bar when the price is too old, and says what still works", async () => {
        provider({ ...fresh, state: "stale", newSwaps: false });
        render(() => <PriceAlert />);

        const bar = await screen.findByTestId("price-alert");
        expect(bar.getAttribute("role")).toEqual("alert");
        expect(bar.textContent).toContain("price_alert_stale");
        expect(bar.textContent).toContain("price_alert_explanation");
    });

    test("says so when there has been no price at all", async () => {
        provider({ mode: "market", state: "none", newSwaps: false });
        render(() => <PriceAlert />);

        const bar = await screen.findByTestId("price-alert");
        expect(bar.textContent).toContain("price_alert_none");
    });

    test("shows nothing when the provider does not answer", async () => {
        provider({}, 500);
        render(() => <PriceAlert />);

        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(screen.queryByTestId("price-alert")).toBeNull();
    });
});
