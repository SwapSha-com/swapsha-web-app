import { Show, createSignal, onCleanup, onMount } from "solid-js";

import { useGlobalContext } from "../context/Global";
import {
    type MarketRateInfo,
    formatMarketRate,
    getMarketRate,
    marketRatePollMs,
    marketRateSources,
    pairsNeedRefresh,
} from "../utils/marketRate";
import ExternalLink from "./ExternalLink";

// SwapSha (blueprint D69 to D74): the rate the amounts above were worked out
// with, where it comes from, and a plain line when new swaps wait for a
// fresh price. Nothing is shown for a provider that does not follow a market.
const MarketRate = () => {
    const { t, fetchPairs } = useGlobalContext();
    const [info, setInfo] = createSignal<MarketRateInfo | undefined>();

    const refresh = async () => {
        const previous = info();
        const next = await getMarketRate();
        setInfo(next);

        // The rate moves, and the pair's hash with it: a swap asked for
        // with an old hash is turned down, so the pairs follow the rate
        if (pairsNeedRefresh(previous, next)) {
            await fetchPairs().catch(() => undefined);
        }
    };

    onMount(() => {
        void refresh();
        const timer = setInterval(() => void refresh(), marketRatePollMs);
        onCleanup(() => clearInterval(timer));
    });

    const shown = () => {
        const current = info();
        return current !== undefined && current.mode !== "fixed"
            ? current
            : undefined;
    };

    const sourceUrl = () => {
        const source = shown()?.source;
        return source === undefined ? undefined : marketRateSources[source];
    };

    return (
        <Show when={shown()}>
            <div class="market-rate" data-testid="market-rate">
                <Show when={shown()?.rate !== undefined}>
                    <span data-testid="market-rate-line">
                        {t("market_rate", {
                            rate: formatMarketRate(shown()?.rate ?? 0),
                        })}
                    </span>
                    <Show when={shown()?.mode === "market" && sourceUrl()}>
                        {" "}
                        <ExternalLink
                            href={sourceUrl() ?? ""}
                            data-testid="market-rate-source">
                            {t("market_rate_source", {
                                source: shown()?.source,
                            })}
                        </ExternalLink>
                    </Show>
                </Show>
                <Show when={shown()?.mode === "operator"}>
                    <p
                        class="market-rate-notice"
                        data-testid="market-rate-operator">
                        {t("market_rate_operator")}
                    </p>
                </Show>
                <Show when={shown()?.newSwaps === false}>
                    <p
                        class="market-rate-notice"
                        data-testid="market-rate-paused">
                        {t(
                            shown()?.state === "none"
                                ? "market_rate_waiting"
                                : "market_rate_paused",
                        )}
                    </p>
                </Show>
            </div>
        </Show>
    );
};

export default MarketRate;
