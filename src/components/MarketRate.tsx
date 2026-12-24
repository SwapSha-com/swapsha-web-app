import {
    type Accessor,
    Show,
    createMemo,
    createSignal,
    onCleanup,
    onMount,
} from "solid-js";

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
//
// Dec 23 (the operator): the rate sits in the "Fees and rate" drop-down
// under the Create Swap button, while a line saying new swaps wait stays in
// view above the button. The page asks for the rate once and both parts
// read the same answer.
export const createMarketRate = (): Accessor<MarketRateInfo | undefined> => {
    const { fetchPairs } = useGlobalContext();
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

    const shown = createMemo(() => {
        const current = info();
        return current !== undefined && current.mode !== "fixed"
            ? current
            : undefined;
    });
    return shown;
};

type RateProps = { info: Accessor<MarketRateInfo | undefined> };

// The rate and its source, each on a row of its own
export const MarketRateRows = (props: RateProps) => {
    const { t } = useGlobalContext();

    const sourceUrl = () => {
        const source = props.info()?.source;
        return source === undefined ? undefined : marketRateSources[source];
    };

    return (
        <Show when={props.info()?.rate !== undefined}>
            <div class="market-rate" data-testid="market-rate">
                <div class="fees-row fees-row-main">
                    <span>{t("market_rate_label")}</span>
                    <span class="fees-row-value" data-testid="market-rate-line">
                        {t("market_rate_value", {
                            rate: formatMarketRate(props.info()?.rate ?? 0),
                        })}
                    </span>
                </div>
                <Show when={props.info()?.mode === "market" && sourceUrl()}>
                    <div class="fees-row fees-row-sub">
                        <span>{t("market_rate_source_label")}</span>
                        <ExternalLink
                            href={sourceUrl() ?? ""}
                            data-testid="market-rate-source">
                            {props.info()?.source}
                        </ExternalLink>
                    </div>
                </Show>
            </div>
        </Show>
    );
};

// What the user must see before pressing Create Swap
export const MarketRateNotices = (props: RateProps) => {
    const { t } = useGlobalContext();

    return (
        <>
            <Show when={props.info()?.mode === "operator"}>
                <p
                    class="market-rate-notice"
                    data-testid="market-rate-operator">
                    {t("market_rate_operator")}
                </p>
            </Show>
            <Show when={props.info()?.newSwaps === false}>
                <p class="market-rate-notice" data-testid="market-rate-paused">
                    {t(
                        props.info()?.held
                            ? "market_rate_held"
                            : props.info()?.state === "none"
                              ? "market_rate_waiting"
                              : "market_rate_paused",
                    )}
                </p>
            </Show>
        </>
    );
};

const MarketRate = () => {
    const info = createMarketRate();

    return (
        <>
            <MarketRateRows info={info} />
            <MarketRateNotices info={info} />
        </>
    );
};

export default MarketRate;
