import type { OwnNodeUtxo } from "../utils/ownNodes";
import type { UtxoAsset } from "./core";
import type { OnlineHelp } from "./page";

// SwapSha B5 stage 2b (blueprint D68): what the rescue page can do when it
// lives inside the swap page: ask the install's own two nodes (the client
// service under /chain/, D67) to find a lockup and to send the finished
// transaction. The provider's API is not asked for anything, so this also
// rescues a swap the provider denies or has forgotten.
//
// Kept apart from page.ts on purpose: the offline file is built from page.ts
// and core.ts alone and must hold no code that reaches a network. What
// reaches the nodes is handed in here, so it can also be tested with
// stand-ins.

export type OwnNodes = {
    scan: (asset: string, address: string) => Promise<OwnNodeUtxo[]>;
    transaction: (
        asset: string,
        txid: string,
        height?: number,
    ) => Promise<string | undefined>;
    height: (asset: string) => Promise<number>;
    feeRate: (asset: string) => Promise<number>;
    send: (asset: string, transactionHex: string) => Promise<string>;
};

const nodeNames: Record<UtxoAsset, string> = {
    BTC: "Bitcoin (BLAKE2b)",
    SHA256: "Spamcoin (SHA-256)",
};

export const makeOnlineHelp = (
    nodes: OwnNodes,
    ownKey: () => string | undefined,
): OnlineHelp => ({
    ownKey,
    height: nodes.height,
    feeRate: nodes.feeRate,
    send: nodes.send,

    findLockup: async (asset, address) => {
        const utxos = await nodes.scan(asset, address);
        if (utxos.length === 0) {
            throw new Error(
                `Your ${nodeNames[asset]} node sees no unspent coins at that address. Either nothing was paid there, the payment has no confirmation yet, or the coins were taken already.`,
            );
        }

        // One lockup is the rule. Should the address have been paid twice,
        // the larger amount first: the page builds one transaction at a time
        const [utxo] = [...utxos].sort((a, b) => b.value - a.value);
        const transactionHex = await nodes.transaction(
            asset,
            utxo.txid,
            utxo.status.confirmed ? utxo.status.block_height : undefined,
        );
        if (transactionHex === undefined) {
            throw new Error(
                `Your ${nodeNames[asset]} node found the coins in transaction ${utxo.txid} but could not give the transaction itself. Paste its raw form from a block explorer.`,
            );
        }
        return transactionHex.trim();
    },
});
