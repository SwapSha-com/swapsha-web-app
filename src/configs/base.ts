import type { Asset, Url } from "boltz-swaps/types";
import type log from "loglevel";

export type Config = {
    apiUrl: Url;
    network: "mainnet" | "testnet" | "regtest";
    isBeta?: boolean;
    assets?: Record<string, Asset>;
    torUrl?: string;
} & typeof defaults;

const defaults = {
    // Disables API endpoints that create cooperative signatures for claim
    // and refund transactions
    // **Should only be enabled for testing purposes**
    cooperativeDisabled: false,

    preventReloadOnPendingSwaps: true,

    loglevel: "info" as log.LogLevelDesc,
    defaultLanguage: "en",
    // SwapSha: plain links only, nothing loads from them. Help goes to the
    // project site; the footer links the source code.
    supportUrl: "https://swapsha.com",
    githubUrl: "https://github.com/SwapSha-com",
    repoUrl: "https://github.com/SwapSha-com/swapsha-web-app",
    // SwapSha: the gas sponsor, CCTP, LayerZero and USDT0 endpoints went with
    // the Ethereum and bridge code (D52); the price providers, support chat
    // and outside preimage check went with the features that used them; the
    // DNS-over-HTTPS resolver went with the BIP-353 lookups (D54).
};

const isTor = () =>
    typeof window !== "undefined" &&
    window.location.hostname.endsWith(".onion");

const chooseUrl = (url?: Url) =>
    url ? (isTor() && url.tor ? url.tor : url.normal) : undefined;

const baseConfig: Omit<Config, "network" | "apiUrl"> = defaults;

export { baseConfig, chooseUrl, isTor };
