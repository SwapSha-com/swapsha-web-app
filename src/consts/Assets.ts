import { config } from "../config";

// SwapSha (blueprint D27, D52, D61): two chains and BTC Lightning, nothing else.
// BTC is the BLAKE2b chain. SHA256 is the SHA-256 chain, an internal symbol
// only; users see "SHAcoin".
export const LN = "LN";
export const BTC = "BTC";
export const SHA256 = "SHA256";

export type AssetType = typeof LN | typeof BTC | typeof SHA256;

export type RefundableAssetType = typeof BTC | typeof SHA256;

export type blockChainsAssets = typeof BTC | typeof SHA256;

const assetDisplayOrder: string[] = [LN, BTC, SHA256];

export const assets: string[] = assetDisplayOrder.filter(
    (asset) => asset === LN || asset in (config.assets ?? {}),
);

export const refundableAssets: string[] = [BTC, SHA256];

// Assets on Bitcoin-style chains (addresses, UTXOs, claims and refunds)
export const btcChains: string[] = [BTC, SHA256];

const assetDisplaySymbols: Record<string, string> = {
    [SHA256]: "SHAcoin",
};

export const getAssetDisplaySymbol = (asset: string): string =>
    assetDisplaySymbols[asset] ?? asset;

export const getAssetNetwork = (asset: string): string | null => {
    switch (asset) {
        case BTC:
            return "BLAKE2b";
        case SHA256:
            return "SHA-256";
        case LN:
            return "Lightning";
        default:
            return null;
    }
};
