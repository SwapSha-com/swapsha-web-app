import { hex } from "@scure/base";
import { Transaction } from "@scure/btc-signer";
import { setBoltzSwapsConfig } from "boltz-swaps/config";
import {
    ClaimFeeTooHighError,
    type UtxoAsset,
    claimChainSwapUtxo,
} from "boltz-swaps/utxo";

import { destination, lockupTransaction, makeSwap } from "../rescue/fixture";

// Review finding M1 (Dec 18): the fee of the user's claim, by the user's own
// node and not by what the provider's lockup leaves over. Real transactions,
// nothing mocked but the provider, who does not answer.

const receiveAmount = 49_000;

const claimOf = async (
    locked: number,
    options: {
        asset?: UtxoAsset;
        cooperative?: boolean;
        fee?: { feePerVbyte: number; maxExtraFee: number };
    } = {},
) => {
    const asset = options.asset ?? "BTC";
    const swap = makeSwap(asset === "BTC" ? "SHA256" : "BTC", asset);
    const lockup = lockupTransaction(
        swap.file.claimDetails.lockupAddress,
        locked,
    );

    const result = await claimChainSwapUtxo({
        id: swap.file.id,
        asset,
        network: "mainnet",
        serverPublicKey: swap.file.claimDetails.serverPublicKey,
        swapTree: swap.file.claimDetails.tree as never,
        claimKeys: swap.claimKey,
        preimage: swap.preimage,
        claimAddress: destination,
        receiveAmount,
        lockupTxHex: lockup.hex,
        cooperative: options.cooperative ?? false,
        fee: options.fee,
    });

    const tx = Transaction.fromRaw(hex.decode(result.transactionHex), {
        allowUnknownOutputs: true,
    });
    const received = Number(tx.getOutput(0).amount);
    return {
        result,
        received,
        paid: locked - received,
        vsize: tx.vsize,
    };
};

describe("the fee of the user's claim (review finding M1)", () => {
    const fetchBefore = globalThis.fetch;

    beforeAll(() => {
        setBoltzSwapsConfig({
            network: "mainnet",
            boltzApiUrl: "http://provider.invalid",
            assets: { BTC: { blake2b: true }, SHA256: {} } as never,
        });
    });
    beforeEach(() => {
        // The provider does not answer
        globalThis.fetch = (() =>
            Promise.reject(new Error("provider down"))) as typeof fetch;
    });
    afterEach(() => {
        globalThis.fetch = fetchBefore;
    });

    test("without fee terms the provider's lockup sets the fee: 1 sat", async () => {
        const claim = await claimOf(receiveAmount + 1);
        expect(claim.paid).toEqual(1);
        expect(claim.received).toEqual(receiveAmount);
        expect(claim.result.extraFee).toBeUndefined();
    });

    test.each(["BTC", "SHA256"] as UtxoAsset[])(
        "%s: with fee terms the same lockup pays what the node asks for",
        async (asset) => {
            const claim = await claimOf(receiveAmount + 1, {
                asset,
                fee: { feePerVbyte: 2, maxExtraFee: 980 },
            });

            // The fee is the node's rate over the size of the signed claim
            expect(claim.paid).toEqual(Math.ceil(2 * claim.vsize));
            expect(claim.paid / claim.vsize).toBeGreaterThanOrEqual(2);
            // What the swap did not set aside comes out of what is received
            expect(claim.result.extraFee).toEqual(claim.paid - 1);
            expect(claim.received).toEqual(
                receiveAmount - claim.result.extraFee!,
            );
            expect(claim.result.cooperative).toEqual(false);
        },
    );

    test("a swap that set enough aside is claimed as before", async () => {
        const claim = await claimOf(receiveAmount + 2_000, {
            fee: { feePerVbyte: 2, maxExtraFee: 980 },
        });
        expect(claim.result.extraFee).toEqual(0);
        expect(claim.received).toEqual(receiveAmount);
        expect(claim.paid).toEqual(2_000);
    });

    test("beyond the limit there is no claim, and the provider hears nothing", async () => {
        const asked: unknown[] = [];
        globalThis.fetch = ((...args: unknown[]) => {
            asked.push(args);
            return Promise.reject(new Error("provider down"));
        }) as typeof fetch;

        const attempt = claimOf(receiveAmount + 1, {
            cooperative: true,
            fee: { feePerVbyte: 50, maxExtraFee: 980 },
        });
        await expect(attempt).rejects.toThrow(ClaimFeeTooHighError);
        await expect(attempt).rejects.toThrow(
            "more in fees than the swap set aside; the limit is 980",
        );
        expect(asked).toEqual([]);
    });

    test("a provider that does not answer: the claim that needs nobody goes out, at the node's fee", async () => {
        const claim = await claimOf(receiveAmount + 1, {
            cooperative: true,
            fee: { feePerVbyte: 2, maxExtraFee: 980 },
        });
        expect(claim.result.cooperative).toEqual(false);
        expect(claim.paid).toEqual(Math.ceil(2 * claim.vsize));
    });

    test("a fee rate that is no positive number is refused", async () => {
        await expect(
            claimOf(receiveAmount + 1, {
                fee: { feePerVbyte: Number.NaN, maxExtraFee: 980 },
            }),
        ).rejects.toThrow("not a positive number");
    });
});
