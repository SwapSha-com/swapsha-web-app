import log from "loglevel";

import { getApiUrl } from "./helper";

// SwapSha (blueprint D69 to D74): the provider's rate follows a market price
// from xbt.live, and the provider's /v2/rate says where the rate comes from,
// how fresh it is and whether new swaps are made. The page shows that next
// to the amounts and credits the source, as xbt.live's terms ask.

/** Where the rate comes from: the market, the operator's hand, or the config */
export type MarketRateMode = "market" | "operator" | "fixed";

export type MarketRateInfo = {
    mode: MarketRateMode;
    /** fresh, fallback (the last good price), stale or none */
    state?: string;
    /** Coins of the SHA-256 chain per coin of the BLAKE2b chain */
    rate?: number;
    source?: string;
    newSwaps?: boolean;
    /**
     * The price moved so far in one step that the provider holds it back,
     * and makes no new swaps until it has held for a few minutes (third
     * review, P6). Missing from an older provider.
     */
    held?: boolean;
    /**
     * Whether the provider makes new swaps at all and, if not, why: the
     * operator has them off, the operator paused them, or there is no price
     * fresh enough (backend patch 0082). Missing from an older provider.
     */
    swaps?: { open: boolean; why?: SwapsClosedWhy };
};

export type SwapsClosedWhy = "off" | "paused" | "price";

const isWhy = (value: unknown): value is SwapsClosedWhy =>
    value === "off" || value === "paused" || value === "price";

const parseSwaps = (value: unknown): MarketRateInfo["swaps"] => {
    if (value === null || typeof value !== "object") {
        return undefined;
    }
    const { open, why } = value as Record<string, unknown>;
    if (typeof open !== "boolean") {
        return undefined;
    }
    return { open, why: isWhy(why) ? why : undefined };
};

/**
 * Why no new swap can be made right now, or undefined when one can. An
 * older provider says nothing of swaps as a whole; then only a price that
 * is too old or missing counts.
 */
export const swapsClosedWhy = (
    info: MarketRateInfo | undefined,
): SwapsClosedWhy | undefined => {
    if (info === undefined) {
        return undefined;
    }
    if (info.swaps !== undefined) {
        return info.swaps.open ? undefined : (info.swaps.why ?? "off");
    }
    return info.mode !== "fixed" &&
        info.newSwaps === false &&
        (info.state === "stale" || info.state === "none" || info.held === true)
        ? "price"
        : undefined;
};

/** The only source the page links to; the address is the page's, not the provider's */
export const marketRateSources: Record<string, string> = {
    "xbt.live": "https://xbt.live/",
};

/**
 * How often the page asks its provider. The provider gets a new price about
 * twice a minute, and each new rate changes the pair's hash; asking often
 * keeps the time short in which the page still holds the old one.
 */
export const marketRatePollMs = 5_000;

/**
 * Whether the pairs have to be read again: the rate in force changed, or
 * new swaps stopped or started. A swap asked for with the hash of an old
 * rate is turned down, so the page keeps the pairs in step with the rate.
 */
export const pairsNeedRefresh = (
    previous: MarketRateInfo | undefined,
    next: MarketRateInfo | undefined,
): boolean => {
    if (next === undefined || next.mode === "fixed") {
        return false;
    }

    return (
        previous === undefined ||
        previous.mode !== next.mode ||
        previous.rate !== next.rate ||
        previous.newSwaps !== next.newSwaps
    );
};

const requestTimeoutMs = 10_000;

const isMode = (value: unknown): value is MarketRateMode =>
    value === "market" || value === "operator" || value === "fixed";

/** What the provider says; undefined when it says nothing usable */
export const parseMarketRate = (body: unknown): MarketRateInfo | undefined => {
    if (body === null || typeof body !== "object") {
        return undefined;
    }

    const answer = body as Record<string, unknown>;
    if (!isMode(answer.mode)) {
        return undefined;
    }

    const rate =
        typeof answer.rate === "number" &&
        Number.isFinite(answer.rate) &&
        answer.rate > 0
            ? answer.rate
            : undefined;

    return {
        mode: answer.mode,
        rate,
        state: typeof answer.state === "string" ? answer.state : undefined,
        source: typeof answer.source === "string" ? answer.source : undefined,
        newSwaps:
            typeof answer.newSwaps === "boolean" ? answer.newSwaps : undefined,
        held:
            answer.held !== null && typeof answer.held === "object"
                ? true
                : undefined,
        swaps: parseSwaps(answer.swaps),
    };
};

/**
 * Asks the provider about its rate. Undefined when it does not answer or has
 * no such address (a provider from before the market rate): the page then
 * shows nothing, and swaps go on as the pairs say.
 */
export const getMarketRate = async (): Promise<MarketRateInfo | undefined> => {
    try {
        const response = await fetch(`${getApiUrl()}/v2/rate`, {
            signal: AbortSignal.timeout(requestTimeoutMs),
        });
        if (!response.ok) {
            return undefined;
        }

        return parseMarketRate((await response.json()) as unknown);
    } catch (error) {
        log.debug("Could not read the provider's rate", error);
        return undefined;
    }
};

/** Six significant digits, never as an exponent: 0.00273049, 1.25, 366.235 */
export const formatMarketRate = (rate: number): string => {
    if (!Number.isFinite(rate) || rate <= 0) {
        return "";
    }

    const digits = Math.min(12, Math.max(0, 5 - Math.floor(Math.log10(rate))));
    const fixed = rate.toFixed(digits);

    return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
};
