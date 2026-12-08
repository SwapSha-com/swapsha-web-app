import type { Config } from "src/configs/base";

// SwapSha runs on three networks: mainnet, testnet4 and regtest. testnet4 is
// its only public test network, so "testnet" here always means testnet4 (the
// swap library and boltz-core call it "testnet"). Unset means mainnet. Any
// other value stops the page from loading, so a typo cannot quietly put the
// page on another network than its provider.
export const parseNetwork = (value: string | undefined): Config["network"] => {
    switch ((value ?? "").trim().toLowerCase()) {
        case "":
        case "mainnet":
            return "mainnet";
        case "testnet4":
        case "testnet":
            return "testnet";
        case "regtest":
            return "regtest";
        default:
            throw new Error(
                `VITE_SWAPSHA_NETWORK must be mainnet, testnet4 or regtest, not "${String(value)}"`,
            );
    }
};

// The name shown in the top bar on a test network.
export const networkLabel = (network: string): string =>
    network === "testnet" ? "TESTNET4" : network.toUpperCase();
