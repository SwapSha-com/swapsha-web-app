import { BigNumber } from "bignumber.js";
import { SwapType } from "boltz-swaps/types";

import { BTC, SHA256 } from "../../src/consts/Assets";
import {
    calculateBoltzFeeOnSend,
    calculateReceiveAmount,
    calculateSendAmount,
    directionRate,
    feePercentText,
    sendLimits,
} from "../../src/utils/calculate";

describe("Calculate amounts", () => {
    const swapFees = {
        swapType: SwapType.Submarine,
        minerFee: 147,
        boltzFee: 0.1,
    };

    const reverseSwapFees = {
        swapType: SwapType.Reverse,
        minerFee: 428,
        boltzFee: 0.25,
    };

    describe("should calculate Swap amounts", () => {
        test.each`
            sendAmount            | receiveAmount
            ${BigNumber(10157)}   | ${BigNumber(10000)}
            ${BigNumber(12473)}   | ${BigNumber(12313)}
            ${BigNumber(4299409)} | ${BigNumber(4294967)}
            ${BigNumber(62531)}   | ${BigNumber(62321)}
        `(
            "calculate amounts $sendAmount <-> $receiveAmount",
            ({ sendAmount, receiveAmount }) => {
                expect(
                    calculateReceiveAmount(
                        sendAmount,
                        swapFees.boltzFee,
                        swapFees.minerFee,
                        swapFees.swapType,
                    ),
                ).toEqual(receiveAmount);
                expect(
                    calculateSendAmount(
                        receiveAmount,
                        swapFees.boltzFee,
                        swapFees.minerFee,
                        swapFees.swapType,
                    ),
                ).toEqual(sendAmount);
            },
        );

        test("should not return negative numbers", () => {
            expect(
                calculateReceiveAmount(
                    BigNumber(0),
                    swapFees.boltzFee,
                    swapFees.minerFee,
                    swapFees.swapType,
                ),
            ).toEqual(BigNumber(0));
        });
    });

    describe("should calculate Reverse Swap amounts", () => {
        test.each`
            sendAmount            | receiveAmount
            ${BigNumber(1000000)} | ${BigNumber(997072)}
            ${BigNumber(10000)}   | ${BigNumber(9547)}
            ${BigNumber(122344)}  | ${BigNumber(121610)}
            ${BigNumber(4294967)} | ${BigNumber(4283801)}
        `(
            "calculate amounts $sendAmount <-> $receiveAmount",
            ({ sendAmount, receiveAmount }) => {
                expect(
                    calculateReceiveAmount(
                        sendAmount,
                        reverseSwapFees.boltzFee,
                        reverseSwapFees.minerFee,
                        reverseSwapFees.swapType,
                    ),
                ).toEqual(receiveAmount);
                expect(
                    calculateSendAmount(
                        receiveAmount,
                        reverseSwapFees.boltzFee,
                        reverseSwapFees.minerFee,
                        reverseSwapFees.swapType,
                    ),
                ).toEqual(sendAmount);
            },
        );

        test("should not return negative numbers", () => {
            expect(
                calculateReceiveAmount(
                    BigNumber(0),
                    reverseSwapFees.boltzFee,
                    reverseSwapFees.minerFee,
                    reverseSwapFees.swapType,
                ),
            ).toEqual(BigNumber(0));
        });
    });

    describe("should calculate Boltz fee based on send amount", () => {
        test.each`
            sendAmount            | receiveAmount         | fee
            ${BigNumber(10157)}   | ${BigNumber(10000)}   | ${BigNumber(10)}
            ${BigNumber(12473)}   | ${BigNumber(12313)}   | ${BigNumber(13)}
            ${BigNumber(4299409)} | ${BigNumber(4294967)} | ${BigNumber(4295)}
            ${BigNumber(62531)}   | ${BigNumber(62321)}   | ${BigNumber(63)}
            ${BigNumber(100)}     | ${BigNumber(-47)}     | ${BigNumber(0)}
        `(
            "should calculate fee for Swaps $sendAmount -> $fee",
            ({ sendAmount, receiveAmount, fee }) => {
                expect(
                    calculateBoltzFeeOnSend(
                        sendAmount,
                        swapFees.boltzFee,
                        swapFees.minerFee,
                        swapFees.swapType,
                    ),
                ).toEqual(fee);
                expect(
                    sendAmount
                        .minus(
                            calculateBoltzFeeOnSend(
                                sendAmount,
                                swapFees.boltzFee,
                                swapFees.minerFee,
                                swapFees.swapType,
                            ),
                        )
                        .minus(swapFees.minerFee),
                ).toEqual(receiveAmount);
            },
        );

        test.each`
            sendAmount            | receiveAmount         | fee
            ${BigNumber(1000000)} | ${BigNumber(997072)}  | ${BigNumber(2500)}
            ${BigNumber(10000)}   | ${BigNumber(9547)}    | ${BigNumber(25)}
            ${BigNumber(122344)}  | ${BigNumber(121610)}  | ${BigNumber(306)}
            ${BigNumber(4294967)} | ${BigNumber(4283801)} | ${BigNumber(10738)}
        `(
            "should calculate fee for Reverse Swaps $sendAmount -> $fee",
            ({ sendAmount, receiveAmount, fee }) => {
                expect(
                    calculateBoltzFeeOnSend(
                        sendAmount,
                        reverseSwapFees.boltzFee,
                        reverseSwapFees.minerFee,
                        reverseSwapFees.swapType,
                    ),
                ).toEqual(fee);
                expect(
                    sendAmount
                        .minus(
                            calculateBoltzFeeOnSend(
                                sendAmount,
                                reverseSwapFees.boltzFee,
                                reverseSwapFees.minerFee,
                                reverseSwapFees.swapType,
                            ),
                        )
                        .minus(reverseSwapFees.minerFee),
                ).toEqual(receiveAmount);
            },
        );

        test.each`
            reverse
            ${false}
            ${true}
        `(
            "should coalesce Boltz fee to 0 when sendAmount is NaN",
            ({ reverse }) => {
                expect(
                    calculateBoltzFeeOnSend(BigNumber(NaN), 0.1, 123, reverse),
                ).toEqual(BigNumber(0));
            },
        );

        test("should calculate negative fees", () => {
            expect(
                calculateBoltzFeeOnSend(
                    BigNumber(1_000_000),
                    -0.1,
                    swapFees.minerFee,
                    swapFees.swapType,
                ),
            ).toEqual(BigNumber(-1000));
        });
    });
    // SwapSha (D19): a rate other than one for one. The expected amounts are
    // what the provider's formula gives (send times rate, less the fee
    // rounded up, less the miner fees, rounded down), checked against it on
    // 180,000 random amounts when this was written.
    describe("with a rate", () => {
        const fee = 0.5;
        // the provider's lockup (305) and the user's claim (111)
        const minerFees = 416;

        test.each([
            [100_000, 0.5, 49_334],
            [1_000_000, 0.5, 497_084],
            [500_000, 2, 994_584],
            [123_457, 0.3, 36_435],
            [100, 0.5, 0],
        ])("sending %i at rate %s gives %i", (send, rate, receive) => {
            expect(
                calculateReceiveAmount(
                    BigNumber(send),
                    fee,
                    minerFees,
                    SwapType.Chain,
                    rate,
                ).toNumber(),
            ).toEqual(receive);
        });

        test.each([
            [49_334, 0.5, 100_000],
            [497_084, 0.5, 1_000_000],
            [994_584, 2, 500_000],
            [50_000, 0.5, 101_340],
            [1_000_000, 2, 502_722],
        ])("to receive %i at rate %s, send %i", (receive, rate, send) => {
            const sendAmount = calculateSendAmount(
                BigNumber(receive),
                fee,
                minerFees,
                SwapType.Chain,
                rate,
            );
            expect(sendAmount.toNumber()).toEqual(send);

            // it is the least that is enough
            const received = (amount: number) =>
                calculateReceiveAmount(
                    BigNumber(amount),
                    fee,
                    minerFees,
                    SwapType.Chain,
                    rate,
                ).toNumber();
            expect(received(send)).toBeGreaterThanOrEqual(receive);
            expect(received(send - 1)).toBeLessThan(receive);
        });

        test("the fee is taken from what is received", () => {
            expect(
                calculateBoltzFeeOnSend(
                    BigNumber(100_000),
                    fee,
                    minerFees,
                    SwapType.Chain,
                    0.5,
                ).toNumber(),
            ).toEqual(250);
            expect(
                calculateBoltzFeeOnSend(
                    BigNumber(500_000),
                    fee,
                    minerFees,
                    SwapType.Chain,
                    2,
                ).toNumber(),
            ).toEqual(5_000);
        });

        test("rate 1, no rate and an impossible rate all work one for one", () => {
            const oneForOne = 99_084;
            for (const rate of [1, undefined, 0, -2, Number.NaN, Infinity]) {
                expect(
                    calculateReceiveAmount(
                        BigNumber(100_000),
                        fee,
                        minerFees,
                        SwapType.Chain,
                        rate,
                    ).toNumber(),
                ).toEqual(oneForOne);
                expect(
                    calculateSendAmount(
                        BigNumber(oneForOne),
                        fee,
                        minerFees,
                        SwapType.Chain,
                        rate,
                    ).toNumber(),
                ).toEqual(100_000);
                expect(
                    calculateBoltzFeeOnSend(
                        BigNumber(100_000),
                        fee,
                        minerFees,
                        SwapType.Chain,
                        rate,
                    ).toNumber(),
                ).toEqual(500);
            }
        });

        test("submarine swaps take no rate", () => {
            const without = calculateReceiveAmount(
                BigNumber(100_000),
                fee,
                minerFees,
                SwapType.Submarine,
            );
            expect(
                calculateReceiveAmount(
                    BigNumber(100_000),
                    fee,
                    minerFees,
                    SwapType.Submarine,
                    0.5,
                ),
            ).toEqual(without);
        });

        test("the rate in the direction of the swap", () => {
            // the pair's rate is SHA-256 coins per BTC, in both directions
            expect(directionRate(0.5, BTC)).toEqual(0.5);
            expect(directionRate(0.5, SHA256)).toEqual(2);
            expect(directionRate(1, BTC)).toEqual(1);
            expect(directionRate(1, SHA256)).toEqual(1);
            for (const impossible of [undefined, 0, -2, Number.NaN, Infinity]) {
                expect(directionRate(impossible, BTC)).toEqual(1);
                expect(directionRate(impossible, SHA256)).toEqual(1);
            }
        });

        test("limits are in SHA-256 sats: a BTC amount counts at the rate", () => {
            const limits = { minimal: 50_000, maximal: 1_500_000 };

            expect(sendLimits(limits, 0.5, BTC)).toEqual({
                minimal: 100_000,
                maximal: 3_000_000,
            });
            expect(sendLimits(limits, 0.5, SHA256)).toEqual(limits);
            expect(sendLimits(limits, 1, BTC)).toEqual(limits);
            // rounded so that the amount, times the rate, stays inside
            expect(sendLimits(limits, 0.3, BTC)).toEqual({
                minimal: 166_667,
                maximal: 5_000_000,
            });
        });
    });
});

// Dec 23: the fees' share of the swap, both in the receiving coin
describe("feePercentText", () => {
    test("the total fee as a share of what the swap is worth", () => {
        // 25,000 Spamsuits sent: 89,554 sats of fees, 4,965,123 received
        expect(feePercentText(BigNumber(89_554), BigNumber(4_965_123))).toEqual(
            "1.8%",
        );
        // 5,347,040 sats sent: 1,446 Spamsuits of fees, 25,000 received
        expect(feePercentText(BigNumber(1_446), BigNumber(25_000))).toEqual(
            "5.5%",
        );
    });

    test("nothing while there is no amount", () => {
        expect(feePercentText(BigNumber(0), BigNumber(0))).toBeUndefined();
        expect(feePercentText(BigNumber(500), BigNumber(0))).toBeUndefined();
        expect(feePercentText(BigNumber(500), BigNumber(NaN))).toBeUndefined();
    });
});
