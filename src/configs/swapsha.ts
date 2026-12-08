import { AssetKind } from "boltz-swaps/types";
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

// Two chains only (D27, D52): BTC is the BLAKE2b chain, SHA256 the SHA-256
// chain (shown as Spamcoin). Chain data will come from the install's own
// nodes through the package's client service (D36 item 2, step B4), so no
// public block explorers are listed. BTC is marked blake2b, as in the
// provider's currency config, so its claims, refunds and MuSig2 messages use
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
        },
        SHA256: {
            type: AssetKind.UTXO,
        },
    },
} as Config;

export { config, chooseUrl };
