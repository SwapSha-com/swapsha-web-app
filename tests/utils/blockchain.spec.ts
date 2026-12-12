import type * as BoltzClientModule from "boltz-swaps/client";
import { SwapType } from "boltz-swaps/types";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { BTC } from "../../src/consts/Assets";
import { getSwapUTXOs } from "../../src/utils/blockchain";
import type { ChainSwap } from "../../src/utils/swapCreator";

// SwapSha B4 (D36 item 2, D67): the user's lockup as the own node sees it.
// The provider names the transaction; the node judges it.

const { ownNode, ownOutput, ownTransaction, ownScan, lockupFromProvider } =
    vi.hoisted(() => ({
        ownNode: { present: true },
        ownOutput: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
        ownTransaction:
            vi.fn<(...args: unknown[]) => Promise<string | undefined>>(),
        ownScan: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
        lockupFromProvider:
            vi.fn<
                (...args: unknown[]) => Promise<{ id: string; hex: string }>
            >(),
    }));

vi.mock("../../src/utils/ownNodes", () => ({
    hasOwnNode: () => ownNode.present,
    getOwnNodeOutput: ownOutput,
    getOwnNodeTransaction: ownTransaction,
    scanOwnNodeAddress: ownScan,
}));

vi.mock("../../packages/boltz-swaps/src/client.ts", async () => {
    const actual = await vi.importActual<typeof BoltzClientModule>(
        "../../packages/boltz-swaps/src/client.ts",
    );
    return {
        ...actual,
        getLockupTransaction: lockupFromProvider,
    };
});

// A transaction with two outputs, the second paying the lockup address
// (made with @scure/btc-signer for regtest, the network the tests run on)
const lockupAddress = "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080";
const lockupTx =
    "020000000111111111111111111111111111111111111111111111111111111111111111110000000000ffffffff02e803000000000000225120da4710964f7852695de2da025290e24af6d8c281de5a0b902b7135fd9fd74d2125c1000000000000160014751e76e8199196d454941c45d1b3a323f1433bd600000000";
const lockupTxId =
    "2c709e81423432165a0e094feb9d7854e208d378e476898546f43eae87d938ed";
const timeoutBlockHeight = 985_900;

const swap = {
    id: "swap-1",
    type: SwapType.Chain,
    assetSend: BTC,
    lockupDetails: { lockupAddress, timeoutBlockHeight },
} as unknown as ChainSwap;

const expected = [{ id: lockupTxId, hex: lockupTx, timeoutBlockHeight }];

describe("getSwapUTXOs with the own node (D67)", () => {
    beforeEach(() => {
        ownNode.present = true;
        ownOutput.mockReset();
        ownTransaction.mockReset();
        ownScan.mockReset();
        lockupFromProvider.mockReset();
        lockupFromProvider.mockResolvedValue({
            // the page does not go by the ID the provider gives
            id: "ff".repeat(32),
            hex: lockupTx,
        });
    });

    test("the provider names the transaction, the node says it is unspent", async () => {
        ownOutput.mockResolvedValue({ value: 49_445, confirmations: 0 });

        expect(await getSwapUTXOs(swap)).toEqual(expected);
        expect(lockupFromProvider).toHaveBeenCalledWith(
            "swap-1",
            SwapType.Chain,
        );
        // the ID from the bytes, the output paying the address, mempool counted
        expect(ownOutput).toHaveBeenCalledTimes(1);
        expect(ownOutput).toHaveBeenCalledWith(BTC, lockupTxId, 1, true);
        expect(ownScan).not.toHaveBeenCalled();
    });

    test("a named transaction the node does not have unspent is nothing to refund", async () => {
        ownOutput.mockResolvedValue(undefined);

        expect(await getSwapUTXOs(swap)).toEqual([]);
        expect(ownScan).not.toHaveBeenCalled();
    });

    test("asks about the output that pays the lockup address, and about none when no output does", async () => {
        const elsewhere = {
            ...swap,
            lockupDetails: {
                lockupAddress:
                    "bcrt1pmfr3p9j00pfxjh0zmgp99y8zftmd3s5pmedqhyptwy6lm87hf5ssm803es",
                timeoutBlockHeight,
            },
        } as unknown as ChainSwap;
        ownOutput.mockResolvedValue({ value: 1_000, confirmations: 1 });

        // that address is the first output: asked about as output 0
        expect(await getSwapUTXOs(elsewhere)).toEqual(expected);
        expect(ownOutput).toHaveBeenCalledWith(BTC, lockupTxId, 0, true);

        // an address the transaction does not pay at all
        ownOutput.mockClear();
        lockupFromProvider.mockResolvedValue({
            id: "ff".repeat(32),
            hex: "020000000100000000000000000000000000000000000000000000000000000000000000000000000000ffffffff018813000000000000160014751e76e8199196d454941c45d1b3a323f1433bd600000000",
        });
        expect(await getSwapUTXOs(elsewhere)).toEqual([]);
        expect(ownOutput).not.toHaveBeenCalled();
    });

    test("a node that cannot say is an error, not an empty list", async () => {
        ownOutput.mockRejectedValue(
            new Error("Your BTC (BLAKE2b) node is not answering."),
        );

        await expect(getSwapUTXOs(swap)).rejects.toThrow(/not answering/);
    });

    test("named by its ID alone, the bytes come from the own node", async () => {
        lockupFromProvider.mockResolvedValue({ id: lockupTxId, hex: "" });
        ownTransaction.mockResolvedValue(lockupTx);
        ownOutput.mockResolvedValue({ value: 49_445, confirmations: 2 });

        expect(await getSwapUTXOs(swap)).toEqual(expected);
        expect(ownTransaction).toHaveBeenCalledWith(BTC, lockupTxId);
        expect(ownOutput).toHaveBeenCalledWith(BTC, lockupTxId, 1, true);
        expect(ownScan).not.toHaveBeenCalled();

        // a node that cannot look it up: nothing to go on, and no scan
        ownTransaction.mockResolvedValue(undefined);
        expect(await getSwapUTXOs(swap)).toEqual([]);
        expect(ownScan).not.toHaveBeenCalled();
    });

    test("a provider that answers it knows no lockup: nothing, and no scan", async () => {
        // the API client rejects with the provider's own words
        lockupFromProvider.mockRejectedValue("swap has no lockup transaction");

        expect(await getSwapUTXOs(swap)).toEqual([]);
        expect(ownOutput).not.toHaveBeenCalled();
        expect(ownScan).not.toHaveBeenCalled();
    });

    describe("when the provider does not answer", () => {
        const utxo = (txid: string, vout: number, height: number) => ({
            txid,
            vout,
            value: 50_000,
            status: { confirmed: true, block_height: height },
        });

        beforeEach(() => {
            // the API client throws an Error then
            lockupFromProvider.mockRejectedValue(new Error("Failed to fetch"));
        });

        test("the node's UTXO set is scanned for the address", async () => {
            ownScan.mockResolvedValue([utxo(lockupTxId, 1, 985_800)]);
            ownTransaction.mockResolvedValue(lockupTx);

            expect(await getSwapUTXOs(swap)).toEqual(expected);
            expect(ownScan).toHaveBeenCalledWith(BTC, lockupAddress);
            // with the block's height, for a node without an index
            expect(ownTransaction).toHaveBeenCalledWith(
                BTC,
                lockupTxId,
                985_800,
            );
            expect(ownOutput).not.toHaveBeenCalled();
        });

        test("lists a transaction once, and leaves out one the node cannot give", async () => {
            const other = "cd".repeat(32);
            ownScan.mockResolvedValue([
                utxo(lockupTxId, 0, 985_800),
                utxo(lockupTxId, 1, 985_800),
                utxo(other, 0, 985_700),
            ]);
            ownTransaction.mockImplementation((_asset, txid) =>
                Promise.resolve(txid === lockupTxId ? lockupTx : undefined),
            );

            expect(await getSwapUTXOs(swap)).toEqual(expected);
            expect(ownTransaction).toHaveBeenCalledTimes(2);
        });

        test("nothing found is an empty list", async () => {
            ownScan.mockResolvedValue([]);

            expect(await getSwapUTXOs(swap)).toEqual([]);
        });

        test("a swap that has completed is not scanned for", async () => {
            const done = {
                ...swap,
                status: "transaction.claimed",
            } as unknown as ChainSwap;

            expect(await getSwapUTXOs(done)).toEqual([]);
            expect(ownScan).not.toHaveBeenCalled();
        });
    });

    test("without an own node, the own node is not asked", async () => {
        ownNode.present = false;

        // no block explorer is set up in the tests either
        await expect(getSwapUTXOs(swap)).rejects.toThrow(
            /all block explorer APIs failed/,
        );
        expect(lockupFromProvider).not.toHaveBeenCalled();
        expect(ownOutput).not.toHaveBeenCalled();
        expect(ownScan).not.toHaveBeenCalled();
    });
});
