import { Show, createSignal, onCleanup, onMount } from "solid-js";

import { useGlobalContext } from "../context/Global";
import {
    type MarketRateInfo,
    getMarketRate,
    marketRatePollMs,
} from "../utils/marketRate";

// SwapSha D72 (Mike, Dec 18): when the provider has no market price fresh
// enough to use, it makes no new swaps. The line under the amounts says so
// (MarketRate.tsx), but only on the swap form and in small print. This is a
// bar across the top of every page, so nobody starts on a swap, or wonders
// why one is turned down, while the price is not updating. Swaps already
// made are not affected, and the bar says that too.
//
// Shown only for a price that is too old or was never there. A single late
// answer (the provider's "fallback", common through Tor) changes nothing for
// the user and shows no bar.

/** Whether the provider's price is too old, or missing, for a new swap */
export const priceIsStale = (info: MarketRateInfo | undefined): boolean =>
    info !== undefined &&
    info.mode !== "fixed" &&
    info.newSwaps === false &&
    (info.state === "stale" || info.state === "none");

const PriceAlert = () => {
    const { t } = useGlobalContext();
    const [info, setInfo] = createSignal<MarketRateInfo | undefined>();

    onMount(() => {
        const refresh = async () => {
            setInfo(await getMarketRate());
        };
        void refresh();
        const timer = setInterval(() => void refresh(), marketRatePollMs);
        onCleanup(() => clearInterval(timer));
    });

    return (
        <Show when={priceIsStale(info())}>
            <div
                id="price-alert"
                class="banner"
                role="alert"
                data-testid="price-alert">
                <strong>
                    {t(
                        info()?.state === "none"
                            ? "price_alert_none"
                            : "price_alert_stale",
                    )}
                </strong>{" "}
                {t("price_alert_explanation")}
            </div>
        </Show>
    );
};

export default PriceAlert;
