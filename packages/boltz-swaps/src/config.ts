import type { Asset } from "./types.ts";

// Runtime configuration the host application injects so library code can
// reach the provider's API and resolve asset metadata.
//
// SwapSha: the Ethereum, Solana, Tron and bridge settings (gas sponsor, gas
// top-up, CCTP and LayerZero endpoints, slippage) are gone with that code
// (D52), and so is the status-source setting, which only the removed
// all-in-one client read.
export interface BoltzSwapsConfig<A extends string = string> {
    assets: Record<A, Asset>;
    // Resolved provider API base URL (after clearnet/onion switching). The
    // fetcher reads this on every call so onion mode stays dynamic. Empty
    // means the page's own origin.
    boltzApiUrl: string;
    // Referral header value. Read on every request.
    referral?: string;

    // Network for UTXO operations (e.g. chain-swap claims). Defaults to
    // "mainnet".
    network?: "mainnet" | "testnet" | "regtest";

    // When true, cooperative-signature endpoints throw before sending.
    // Should only be used for testing.
    cooperativeDisabled?: boolean;

    // DNS-over-HTTPS resolver endpoint used for BIP-353 DNSSEC proofs.
    // Defaults to Cloudflare.
    dnsOverHttps?: string;
}

// Loose input shape accepted by `setBoltzSwapsConfig`. Missing fields fall
// back to the defaults below.
export type BoltzSwapsConfigInput<A extends string = string> = Partial<
    BoltzSwapsConfig<A>
>;

// SwapSha: no default provider. Upstream defaulted to Boltz's own API; an
// empty base URL sends requests to the origin that served the page.
const DEFAULT_API_URL = "";

const defaultsAssets: Record<string, Asset> = {};

// Builds a getter-proxy so dynamic inputs stay dynamic: every property read
// re-resolves the underlying input and falls back to the default if
// undefined.
const mergeWithDefaults = <A extends string>(
    input: BoltzSwapsConfigInput<A>,
): BoltzSwapsConfig<A> => {
    const merged = {} as BoltzSwapsConfig<A>;
    Object.defineProperty(merged, "assets", {
        enumerable: true,
        get: () => input.assets ?? (defaultsAssets as Record<A, Asset>),
    });
    Object.defineProperty(merged, "boltzApiUrl", {
        enumerable: true,
        get: () => input.boltzApiUrl ?? DEFAULT_API_URL,
    });
    for (const key of [
        "referral",
        "cooperativeDisabled",
        "network",
        "dnsOverHttps",
    ] as const) {
        Object.defineProperty(merged, key, {
            enumerable: true,
            get: () => input[key],
        });
    }
    return merged;
};

let active: BoltzSwapsConfig = mergeWithDefaults({});

export const setBoltzSwapsConfig = <A extends string = string>(
    config: BoltzSwapsConfigInput<A>,
): void => {
    active = mergeWithDefaults(config) as BoltzSwapsConfig;
};

export const getBoltzSwapsConfig = (): BoltzSwapsConfig => active;

export const getBoltzApiUrl = (): string => getBoltzSwapsConfig().boltzApiUrl;

export const getReferralHeader = (): string | undefined =>
    getBoltzSwapsConfig().referral;

export const isCooperativeDisabled = (): boolean =>
    getBoltzSwapsConfig().cooperativeDisabled === true;

export const getConfiguredNetwork = (): "mainnet" | "testnet" | "regtest" =>
    getBoltzSwapsConfig().network ?? "mainnet";

const DEFAULT_DNS_OVER_HTTPS = "https://1.1.1.1/dns-query";

export const getDnsOverHttps = (): string =>
    getBoltzSwapsConfig().dnsOverHttps ?? DEFAULT_DNS_OVER_HTTPS;
