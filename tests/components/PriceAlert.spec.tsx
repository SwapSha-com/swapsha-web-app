import { render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import PriceAlert, { priceIsStale } from "../../src/components/PriceAlert";
import {
    type MarketRateInfo,
    parseMarketRate,
    swapsClosedWhy,
} from "../../src/utils/marketRate";
import { swapsClosed } from "../../src/utils/swapsClosed";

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
        // A price that jumped and is held back (third review, P6)
        [{ ...fresh, newSwaps: false, held: true }, true],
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

    // Third review, P6 (Dec 20)
    test("says so while a price that jumped is held back", async () => {
        provider({
            ...fresh,
            state: "fallback",
            newSwaps: false,
            held: { rate: 0.005, percent: 25, seconds: 30, holdSeconds: 150 },
            swaps: { open: false, why: "price" },
        });
        render(() => <PriceAlert />);

        const bar = await screen.findByTestId("price-alert");
        expect(bar.textContent).toContain("price_alert_held");
        expect(bar.textContent).toContain("price_alert_held_explanation");
        expect(bar.textContent).not.toContain("price_alert_stale");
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
        expect(swapsClosed()).toBeUndefined();
    });

    // Dec 18: the provider also says when its operator has swaps off or
    // paused; seen as a refusal only after a swap was filled in
    describe("when the provider makes no new swaps at all", () => {
        test.each([
            ["off", "swaps_alert_off"],
            ["paused", "swaps_alert_paused"],
        ])("says so when swaps are %s", async (why, title) => {
            provider({ ...fresh, swaps: { open: false, why } });
            render(() => <PriceAlert />);

            const bar = await screen.findByTestId("price-alert");
            expect(bar.getAttribute("data-why")).toEqual(why);
            expect(bar.textContent).toContain(title);
            expect(bar.textContent).toContain("swaps_alert_explanation");
            // The swap button reads this and cannot be pressed
            expect(swapsClosed()).toEqual(why);
        });

        test("tells the button about a stale price too, and clears it after", async () => {
            provider({
                ...fresh,
                state: "stale",
                newSwaps: false,
                swaps: { open: false, why: "price" },
            });
            const { unmount } = render(() => <PriceAlert />);

            const bar = await screen.findByTestId("price-alert");
            expect(bar.textContent).toContain("price_alert_stale");
            expect(swapsClosed()).toEqual("price");

            unmount();
            expect(swapsClosed()).toBeUndefined();
        });

        test("open swaps show nothing, whatever else is said", async () => {
            provider({ ...fresh, swaps: { open: true } });
            render(() => <PriceAlert />);

            await waitFor(() => expect(fetchMock).toHaveBeenCalled());
            expect(screen.queryByTestId("price-alert")).toBeNull();
            expect(swapsClosed()).toBeUndefined();
        });

        test("reads the provider's answer, and an older provider's", () => {
            expect(
                swapsClosedWhy(
                    parseMarketRate({
                        mode: "fixed",
                        swaps: { open: false, why: "off" },
                    }),
                ),
            ).toEqual("off");
            // A reason this page does not know still closes the button
            expect(
                swapsClosedWhy(
                    parseMarketRate({
                        mode: "market",
                        swaps: { open: false, why: "something new" },
                    }),
                ),
            ).toEqual("off");
            // Before backend patch 0082: only the price is known
            expect(
                swapsClosedWhy(
                    parseMarketRate({
                        mode: "market",
                        state: "stale",
                        newSwaps: false,
                    }),
                ),
            ).toEqual("price");
            expect(swapsClosedWhy(parseMarketRate(fresh))).toBeUndefined();
            expect(swapsClosedWhy(undefined)).toBeUndefined();
        });
    });
});
