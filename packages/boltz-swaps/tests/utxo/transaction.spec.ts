import { hex } from "@scure/base";
import { Transaction as BtcTransaction } from "@scure/btc-signer";
import type * as BoltzCore from "boltz-core";

import { setBoltzSwapsConfig } from "../../src/config.ts";
import { AssetKind } from "../../src/types.ts";
import {
    decodeAddress,
    getConstructClaimTransaction,
    getConstructRefundTransaction,
    getNetwork,
    getOutputAmount,
    getTransaction,
    setCooperativeWitness,
    txToHex,
    txToId,
} from "../../src/utxo/transaction.ts";

const { claimMock, refundMock, targetFeeMock } = vi.hoisted(() => ({
    claimMock: vi.fn(() => ({ kind: "claim-tx" })),
    refundMock: vi.fn(() => ({ kind: "refund-tx" })),
    targetFeeMock: vi.fn((feePerVbyte: number, cb: (fee: bigint) => unknown) =>
        cb(BigInt(feePerVbyte)),
    ),
}));

vi.mock("boltz-core", async (importActual) => ({
    ...(await importActual<typeof BoltzCore>()),
    constructClaimTransaction: claimMock,
    constructRefundTransaction: refundMock,
    targetFee: targetFeeMock,
}));

const REGTEST_ADDR = "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080";
const REGTEST_SCRIPT_HEX = "0014751e76e8199196d454941c45d1b3a323f1433bd6";

const RAW_BTC_TX_HEX =
    "0200000001abababababababababababababababababababababababababababababababab" +
    "0000000000ffffffff010000000000000000016a00000000";
const RAW_BTC_TX_ID =
    "4da07ab29c283e1481b70fd0f182652543c34c1d5c4bb01d5624a09d7501af16";

beforeEach(() => {
    claimMock.mockClear();
    refundMock.mockClear();
    targetFeeMock.mockClear();
    setBoltzSwapsConfig({
        assets: {
            BTC: { type: AssetKind.UTXO, blake2b: true },
            SHA256: { type: AssetKind.UTXO },
        },
    });
});

afterEach(() => {
    setBoltzSwapsConfig({});
});

describe("utxo/transaction", () => {
    describe("getNetwork", () => {
        test("selects the boltz-core network", async () => {
            const { Networks } = await import("boltz-core");
            expect(getNetwork("regtest")).toBe(Networks.regtest);
            expect(getNetwork("mainnet")).toBe(Networks.bitcoin);
            expect(getNetwork("testnet")).toBe(Networks.testnet);
        });
    });

    describe("decodeAddress", () => {
        test("decodes a regtest address to its output script", () => {
            const decoded = decodeAddress(REGTEST_ADDR, "regtest");
            expect(hex.encode(decoded.script)).toBe(REGTEST_SCRIPT_HEX);
        });

        test("throws when the address cannot be decoded", () => {
            expect(() =>
                decodeAddress("not-a-valid-address", "regtest"),
            ).toThrow();
        });
    });

    describe("getTransaction", () => {
        test("parses a raw hex tx and round-trips via txToHex/txToId", () => {
            const tx = getTransaction().fromHex(RAW_BTC_TX_HEX);
            expect(tx).toBeInstanceOf(BtcTransaction);
            expect(txToHex(tx)).toBe(RAW_BTC_TX_HEX);
            expect(txToId(tx)).toBe(RAW_BTC_TX_ID);
        });
    });

    describe("getConstructClaimTransaction", () => {
        const utxos = [{ marker: "utxo" }] as never;
        const destinationScript = hex.decode(REGTEST_SCRIPT_HEX);

        test.each`
            asset       | mode
            ${"BTC"}    | ${"unified"}
            ${"SHA256"} | ${"legacy"}
        `("$asset claims with the $mode sighash", ({ asset, mode }) => {
            const result = getConstructClaimTransaction(asset as string)(
                utxos,
                destinationScript,
                100,
                true,
            );

            expect(claimMock).toHaveBeenCalledWith(
                utxos,
                destinationScript,
                100n,
                true,
                undefined,
                false,
                mode,
            );
            expect(result).toEqual({ kind: "claim-tx" });
        });
    });

    describe("getConstructRefundTransaction", () => {
        const refundDetails = [{ marker: "refund" }] as never;
        const outputScript = hex.decode(REGTEST_SCRIPT_HEX);

        test.each`
            asset       | mode
            ${"BTC"}    | ${"unified"}
            ${"SHA256"} | ${"legacy"}
        `(
            "$asset refunds through targetFee with the $mode sighash",
            ({ asset, mode }) => {
                const result = getConstructRefundTransaction(asset as string)(
                    refundDetails,
                    outputScript,
                    150,
                    5,
                    true,
                );

                expect(targetFeeMock).toHaveBeenCalledTimes(1);
                expect(refundMock).toHaveBeenCalledWith(
                    refundDetails,
                    outputScript,
                    150,
                    5n,
                    true,
                    mode,
                );
                expect(result).toEqual({ kind: "refund-tx" });
            },
        );
    });

    describe("getOutputAmount", () => {
        test("returns the numeric output amount", async () => {
            await expect(
                getOutputAmount({ amount: 12_345n } as never),
            ).resolves.toBe(12_345);
        });
    });

    describe("setCooperativeWitness", () => {
        const aggregated = new Uint8Array(64).fill(7);

        test("BTC finalizes the input with the 65-byte unified signature", () => {
            const updateInput = vi.fn();

            setCooperativeWitness(
                "BTC",
                { updateInput } as never,
                0,
                aggregated,
            );

            const [index, fields] = updateInput.mock.calls[0] as [
                number,
                { finalScriptWitness: Uint8Array[] },
            ];
            expect(index).toBe(0);
            expect(fields.finalScriptWitness).toHaveLength(1);
            expect(fields.finalScriptWitness[0]).toHaveLength(65);
            expect(fields.finalScriptWitness[0][64]).toBe(0x21);
        });

        test("Spamcoin finalizes the input with the 64-byte signature", () => {
            const updateInput = vi.fn();

            setCooperativeWitness(
                "SHA256",
                { updateInput } as never,
                1,
                aggregated,
            );

            expect(updateInput).toHaveBeenCalledWith(1, {
                finalScriptWitness: [aggregated],
            });
        });
    });
});
