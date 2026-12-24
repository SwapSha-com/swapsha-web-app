import { Show, createSignal, onCleanup, onMount } from "solid-js";

import { useGlobalContext } from "../context/Global";
import {
    type MarketRateInfo,
    getMarketRate,
    marketRatePollMs,
    swapsClosedWhy,
} from "../utils/marketRate";
import { setSwapsClosed } from "../utils/swapsClosed";

// SwapSha D72 (the operator, Dec 18): when the provider makes no new swaps, a
// bar across the top of every page says so, and why: there is no market price
// fresh enough to use, or the operator has new swaps off or paused. The line
// under the amounts said it only on the swap form and in small print. So
// nobody starts on a swap, or wonders why one is turned down. Swaps already
// made are not affected, and the bar says that too.
//
// For the price, the bar shows only when it is too old or was never there.
// It also shows while a price that jumped is held back (third review, P6).
// A single late answer (the provider's "fallback", common through Tor)
// changes nothing for the user and shows no bar.

/** Whether the provider's price is too old, or missing, for a new swap */
export const priceIsStale = (info: MarketRateInfo | undefined): boolean =>
    info !== undefined &&
    info.mode !== "fixed" &&
    info.newSwaps === false &&
    (info.state === "stale" || info.state === "none" || info.held === true);

const PriceAlert = () => {
    const { t } = useGlobalContext();
    const [info, setInfo] = createSignal<MarketRateInfo | undefined>();

    onMount(() => {
        const refresh = async () => {
            const next = await getMarketRate();
            setInfo(next);
            // The swap button reads this
            setSwapsClosed(swapsClosedWhy(next));
        };
        void refresh();
        const timer = setInterval(() => void refresh(), marketRatePollMs);
        onCleanup(() => {
            clearInterval(timer);
            setSwapsClosed(undefined);
        });
    });

    const title = () => {
        switch (swapsClosedWhy(info())) {
            case "off":
                return "swaps_alert_off";
            case "paused":
                return "swaps_alert_paused";
            default:
                if (info()?.held) {
                    return "price_alert_held";
                }
                return info()?.state === "none"
                    ? "price_alert_none"
                    : "price_alert_stale";
        }
    };

    return (
        <Show when={swapsClosedWhy(info())} keyed>
            {(why) => (
                <div
                    id="price-alert"
                    class="banner"
                    role="alert"
                    data-why={why}
                    data-testid="price-alert">
                    <strong>{t(title())}</strong>{" "}
                    {t(
                        why === "price"
                            ? info()?.held
                                ? "price_alert_held_explanation"
                                : "price_alert_explanation"
                            : "swaps_alert_explanation",
                    )}
                </div>
            )}
        </Show>
    );
};

export default PriceAlert;
