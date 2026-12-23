import { config } from "../config";

// SwapSha (blueprint D27, D52, D62): two chains and BTC Lightning, nothing else.
// BTC is the BLAKE2b chain. SHA256 is the SHA-256 chain, an internal symbol
// only: users see Spamcoin, ticker SPM (D62, from the community poll of
// Dec 9, 2026, in place of D61's SHAcoin).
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

// The ticker: the coin's unit when amounts are shown in whole coins, and the
// key of its icon and CSS classes.
const assetTickers: Record<string, string> = {
    [SHA256]: "SPM",
};

export const getAssetDisplaySymbol = (asset: string): string =>
    assetTickers[asset] ?? asset;

// The coin's name, as users read it in the page (D62).
const assetNames: Record<string, string> = {
    [BTC]: "Bitcoin",
    [SHA256]: "Spamcoin",
};

export const getAssetName = (asset: string): string =>
    assetNames[asset] ?? asset;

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

// The chain shown next to a coin's name; none for Lightning.
export const getAssetChain = (asset: string): string | null =>
    asset === LN ? null : getAssetNetwork(asset);

// The name with its chain, so a swap reads "Spamcoin (SHA-256)" to
// "Bitcoin (BLAKE2b)" (D62). Lightning keeps its short name.
export const getAssetLabel = (asset: string): string => {
    if (asset === LN) {
        return getAssetDisplaySymbol(asset);
    }
    const network = getAssetNetwork(asset);
    return network === null
        ? getAssetName(asset)
        : `${getAssetName(asset)} (${network})`;
};

// Dec 22 (the operator): the small unit of Spamcoin is called Spamsuits, the
// community's name for it; "sats" is Bitcoin's (BLAKE2b) alone.
export const smallUnitName = (asset: string | undefined): string =>
    asset === SHA256 ? "Spamsuits" : "sats";

// The coin a unit sign is drawn for: Spamcoin orange, or the gold of the
// Bitcoin (BLAKE2b) coin icon (style: [data-coin])
export const unitSignCoin = (asset: string | undefined): string =>
    asset === SHA256 ? SHA256 : BTC;
