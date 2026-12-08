// SwapSha: the Ethereum, Solana, Tron and bridge types (contracts, logs,
// network transports, bridges, gas abstraction, commitment and DEX swaps)
// are gone with that code (D52).

export enum SwapType {
    Submarine = "submarine",
    Reverse = "reverse",
    Chain = "chain",
}

export type FetchOptions = {
    signal?: AbortSignal;
    // Bounds the whole operation end-to-end, not each request.
    timeoutMs?: number;
};

// SwapSha: "BTC" is the BLAKE2b chain and "SHA256" the SHA-256 chain (shown
// to users as Spamcoin, D27). "L-BTC" stays only while the UTXO module still
// carries upstream's Liquid code, which stage 3 replaces.
export type AssetType = "LN" | "BTC" | "SHA256" | "L-BTC";

export type RefundableAssetType = "BTC" | "SHA256" | "L-BTC";

export enum AssetKind {
    UTXO = "UTXO",
}

export enum Explorer {
    Mempool = "mempool",
    Esplora = "esplora",
}

export type Url = {
    normal: string;
    tor?: string;
};

export type ExplorerUrl = Url & {
    id: Explorer;
};

export type Asset = {
    type: AssetKind;
    canSend?: boolean;
    disabled?: boolean;

    blockExplorerUrl?: ExplorerUrl;
    blockExplorerApis?: ExplorerUrl[];
};
