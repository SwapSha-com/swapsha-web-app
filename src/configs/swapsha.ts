import { AssetKind, Explorer } from "boltz-swaps/types";
import { type Config, baseConfig, chooseUrl } from "src/configs/base";
import { parseNetwork } from "src/configs/network";

// SwapSha (blueprint D51): every install serves this page as a client of one
// provider's API. On the Mac, set VITE_SWAPSHA_API_URL in .env.local (not
// committed) to the API interface's LAN address on the Start9. Without it the
// page uses its own origin, for when the package serves page and API together.
const apiUrl =
    (import.meta.env.VITE_SWAPSHA_API_URL as string | undefined) ||
    (typeof window !== "undefined" ? window.location.origin : "");

// Must match the provider's network: "mainnet", "testnet4" or "regtest"
// (src/configs/network.ts). SwapSha refuses new swaps on mainnet until
// Phase 5 (D37).
const network = parseNetwork(
    import.meta.env.VITE_SWAPSHA_NETWORK as string | undefined,
);

// B4 (D36 item 2, D51, D67): chain data comes from the install's own two
// nodes, through the client service the package serves beside the page under
// /chain/ (one prefix per chain, Esplora style; src/utils/ownNodes.ts). No
// public block explorer is listed. VITE_SWAPSHA_CHAIN_URL names another
// address for it; "off" leaves the page without own nodes, as the tests run
// (.env.test), and then heights come from the provider as before B4.
const chainUrl = ((): string | undefined => {
    const set = import.meta.env.VITE_SWAPSHA_CHAIN_URL as string | undefined;
    if (set === "off") {
        return undefined;
    }
    if (set) {
        return set.replace(/\/+$/, "");
    }
    return typeof window !== "undefined"
        ? `${window.location.origin}/chain`
        : undefined;
})();

const ownNode = (symbol: string) =>
    chainUrl === undefined
        ? {}
        : {
              blockExplorerApis: [
                  { id: Explorer.Esplora, normal: `${chainUrl}/${symbol}` },
              ],
          };

// Two chains only (D27, D52): BTC is the BLAKE2b chain, SHA256 the SHA-256
// chain (shown as Spamcoin). BTC is marked blake2b, as in the provider's
// currency config, so its claims, refunds and MuSig2 messages use
// SIGHASH_UNIFIED (0x21).
const config = {
    ...baseConfig,
    network,
    loglevel: "info",
    apiUrl: {
        normal: apiUrl,
    },
    assets: {
        BTC: {
            type: AssetKind.UTXO,
            blake2b: true,
            ...ownNode("BTC"),
        },
        SHA256: {
            type: AssetKind.UTXO,
            ...ownNode("SHA256"),
        },
    },
} as Config;

export { config, chooseUrl };
