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
        expect(pair.canZeroAmount).toEqual(true);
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
});
