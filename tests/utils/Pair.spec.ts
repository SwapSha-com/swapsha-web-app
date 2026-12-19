import { BigNumber } from "bignumber.js";
import type { Pairs } from "boltz-swaps/client";
import { SwapType } from "boltz-swaps/types";

import { BTC, LN, SHA256 } from "../../src/consts/Assets";
import Pair, { RequiredInput } from "../../src/utils/Pair";

// SwapSha pairs as the provider's API serves them (chain values from the
// Start9 on Dec 7, 2026; Lightning values made up for the test).
const pairs = {
    chain: {
        SHA256: {
            BTC: {
                hash: "fb308b1aac685b079a2315be1c6bccd4647db885009991a37f3753fc7c1cacc9",
                rate: 1,
                limits: {
                    maximal: 10_000_000,
                    minimal: 50_000,
                    maximalZeroConf: 0,
                },
                fees: {
                    percentage: 0.5,
                    minerFees: {
                        server: 336,
                        user: { claim: 111, lockup: 185 },
                    },
                },
            },
        },
        BTC: {
            SHA256: {
                hash: "bebd423758b492126344af5d14cb671437c461c35205590d56648fe07320d40c",
                rate: 1,
                limits: {
                    maximal: 10_000_000,
                    minimal: 50_000,
                    maximalZeroConf: 0,
                },
                fees: {
                    percentage: 0.5,
                    minerFees: {
                        server: 336,
                        user: { claim: 134, lockup: 154 },
                    },
                },
            },
        },
    },
    submarine: {
        SHA256: {
            BTC: {
                hash: "submarine-hash",
                rate: 1,
                limits: {
                    maximal: 7_000_000,
                    minimal: 50_000,
                    maximalZeroConf: 0,
                },
                fees: {
                    percentage: 0.5,
                    minerFees: 200,
                    maximalRoutingFee: 0.01,
                },
            },
        },
    },
    reverse: {
        BTC: {
            SHA256: {
                hash: "reverse-hash",
                rate: 1,
                limits: {
                    maximal: 7_000_000,
                    minimal: 50_000,
                },
                fees: {
                    percentage: 0.5,
                    minerFees: { claim: 111, lockup: 185 },
                },
            },
        },
    },
} as unknown as Pairs;

describe("Pair", () => {
    test("Spamcoin to BTC is one chain swap", () => {
        const pair = new Pair(pairs, SHA256, BTC);

        expect(pair.isRoutable).toEqual(true);
        expect(pair.swapToCreate?.type).toEqual(SwapType.Chain);
        expect(pair.requiredInput).toEqual(RequiredInput.Address);
        // Follow-up review N1: no swap without an amount
        expect(pair.canZeroAmount).toEqual(false);
        expect(pair.needsBackup).toEqual(true);
        expect(pair.feePercentage).toEqual(0.5);
        expect(pair.minerFees).toEqual(336 + 111);
        expect(pair.maxRoutingFee).toBeUndefined();
    });

    test("quotes match the provider's terms", async () => {
        const pair = new Pair(pairs, SHA256, BTC);

        // Seen live on Dec 7: 100,000 minus 500 (0.5 %), 336 and 111
        const receive = await pair.calculateReceiveAmount(
            BigNumber(100_000),
            pair.minerFees,
        );
        expect(receive.toNumber()).toEqual(99_053);

        const send = await pair.calculateSendAmount(receive, pair.minerFees);
        expect(send.toNumber()).toEqual(100_000);

        expect(await pair.getMinimum()).toEqual(50_000);
        expect(await pair.getMaximum()).toEqual(10_000_000);
    });

    test("Spamcoin to Lightning is a submarine swap paying BTC Lightning", async () => {
        const pair = new Pair(pairs, SHA256, LN);

        expect(pair.swapToCreate?.type).toEqual(SwapType.Submarine);
        expect(pair.requiredInput).toEqual(RequiredInput.Invoice);
        expect(pair.needsBackup).toEqual(true);
        expect(pair.canZeroAmount).toEqual(false);
        expect(pair.minerFees).toEqual(200);
        expect(pair.maxRoutingFee).toEqual(0.01);

        const creationData = await pair.creationData(
            BigNumber(100_000),
            pair.minerFees,
        );
        expect(creationData?.from).toEqual(SHA256);
        expect(creationData?.to).toEqual(BTC);
        expect(creationData?.pairHash).toEqual("submarine-hash");
    });

    test("Lightning to Spamcoin is a reverse swap paid with BTC Lightning", async () => {
        const pair = new Pair(pairs, LN, SHA256);

        expect(pair.swapToCreate?.type).toEqual(SwapType.Reverse);
        expect(pair.requiredInput).toEqual(RequiredInput.Address);
        expect(pair.needsBackup).toEqual(false);
        expect(pair.minerFees).toEqual(111 + 185);

        const creationData = await pair.creationData(
            BigNumber(100_000),
            pair.minerFees,
        );
        expect(creationData?.from).toEqual(BTC);
        expect(creationData?.to).toEqual(SHA256);
    });

    test("an unknown pair is not routable", async () => {
        const pair = new Pair(pairs, BTC, LN);

        expect(pair.isRoutable).toEqual(false);
        expect(pair.requiredInput).toEqual(RequiredInput.Unknown);
        expect(pair.swapToCreate).toBeUndefined();
        expect(
            (await pair.calculateReceiveAmount(BigNumber(100_000), 0)).isZero(),
        ).toEqual(true);
        expect(await pair.creationData(BigNumber(100_000), 0)).toBeUndefined();
    });

    test("no pairs loaded yet", () => {
        expect(new Pair(undefined, SHA256, BTC).isRoutable).toEqual(false);
    });
    // SwapSha (D19): a rate other than one for one. The pair's rate is
    // SHA-256 coins per BTC and the provider gives the same number in both
    // directions; limits are in SHA-256 sats.
    describe("with a rate of 0.5 SHA-256 per BTC", () => {
        const rated = JSON.parse(JSON.stringify(pairs)) as Pairs;
        for (const [from, to] of [
            [BTC, SHA256],
            [SHA256, BTC],
        ]) {
            const pair = rated[SwapType.Chain][from][to];
            pair.rate = 0.5;
            pair.limits = {
                minimal: 50_000,
                maximal: 1_500_000,
                maximalZeroConf: 0,
            };
            pair.fees.minerFees = {
                server: 305,
                user: { claim: 111, lockup: 154 },
            };
        }

        test("sending BTC: half as many Spamcoin, before fees", async () => {
            const pair = new Pair(rated, BTC, SHA256);
            expect(pair.rate).toEqual(0.5);
            expect(pair.minerFees).toEqual(416);

            const receive = await pair.calculateReceiveAmount(
                BigNumber(100_000),
                pair.minerFees,
            );
            expect(receive.toNumber()).toEqual(49_334);

            const send = await pair.calculateSendAmount(
                receive,
                pair.minerFees,
            );
            expect(send.toNumber()).toEqual(100_000);

            expect(pair.feeOnSend(BigNumber(100_000)).toNumber()).toEqual(250);

            // a BTC amount counts at the rate against the limits
            expect(await pair.getMinimum()).toEqual(100_000);
            expect(await pair.getMaximum()).toEqual(3_000_000);
        });

        test("sending Spamcoin: twice as many BTC, before fees", async () => {
            const pair = new Pair(rated, SHA256, BTC);
            expect(pair.rate).toEqual(2);

            const receive = await pair.calculateReceiveAmount(
                BigNumber(500_000),
                pair.minerFees,
            );
            expect(receive.toNumber()).toEqual(994_584);

            const send = await pair.calculateSendAmount(
                receive,
                pair.minerFees,
            );
            expect(send.toNumber()).toEqual(500_000);

            expect(pair.feeOnSend(BigNumber(500_000)).toNumber()).toEqual(
                5_000,
            );

            expect(await pair.getMinimum()).toEqual(50_000);
            expect(await pair.getMaximum()).toEqual(1_500_000);
        });

        test("the swap is created with the amount the rate gives", async () => {
            const pair = new Pair(rated, BTC, SHA256);

            const data = await pair.creationData(
                BigNumber(1_000_000),
                pair.minerFees,
            );
            expect(data?.sendAmount.toNumber()).toEqual(1_000_000);
            expect(data?.receiveAmount.toNumber()).toEqual(497_084);
            expect(data?.pairHash).toEqual(
                rated[SwapType.Chain][BTC][SHA256].hash,
            );
        });

        test("the Lightning swap types stay one for one", () => {
            expect(new Pair(rated, SHA256, LN).rate).toEqual(1);
            expect(new Pair(rated, LN, SHA256).rate).toEqual(1);
        });

        test("at rate 1 the rate is 1 in both directions", () => {
            expect(new Pair(pairs, BTC, SHA256).rate).toEqual(1);
            expect(new Pair(pairs, SHA256, BTC).rate).toEqual(1);
            expect(new Pair(undefined, SHA256, BTC).rate).toEqual(1);
        });
    });
});
