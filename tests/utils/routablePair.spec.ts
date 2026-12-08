import type { Pairs } from "boltz-swaps/client";

import { BTC, LN, SHA256, assets } from "../../src/consts/Assets";
import { Side } from "../../src/consts/Enums";
import Pair from "../../src/utils/Pair";
import { findRoutablePair } from "../../src/utils/routablePair";

// The pairs the provider's API served on Dec 7, 2026 (D28: Spamcoin and BTC
// both ways on-chain, Spamcoin to BTC Lightning, BTC Lightning to Spamcoin).
const chainPair = {
    hash: "92e7876503a1e25c93ebbf97bb1bbc6e56b8bed3dc2c9ba89b81f9b8d47fd149",
    rate: 1,
    limits: { maximal: 10_000_000, minimal: 50_000, maximalZeroConf: 0 },
    fees: {
        percentage: 0.5,
        minerFees: { server: 305, user: { claim: 111, lockup: 154 } },
    },
};

const pairs = {
    submarine: {
        SHA256: {
            BTC: {
                hash: "9c30f9ca5b314664f6ec7d492d9d0e632f20ffd4735556cec65804d76b09fb38",
                rate: 1,
                limits: {
                    maximal: 10_000_000,
                    minimal: 50_000,
                    maximalZeroConf: 0,
                },
                fees: { percentage: 0.5, minerFees: 167 },
            },
        },
    },
    reverse: {
        BTC: {
            SHA256: {
                hash: "102c95f5e1370c3131786d4a7573452a1a1ef40592b59e3ac7e54287250e3eb5",
                rate: 1,
                limits: { maximal: 10_000_000, minimal: 50_000 },
                fees: {
                    percentage: 0.5,
                    minerFees: { claim: 123, lockup: 170 },
                },
            },
        },
    },
    chain: {
        SHA256: { BTC: chainPair },
        BTC: { SHA256: chainPair },
    },
} as unknown as Pairs;

describe("findRoutablePair", () => {
    test.each`
        side            | from      | to        | expectedFrom | expectedTo
        ${Side.Send}    | ${LN}     | ${BTC}    | ${LN}        | ${SHA256}
        ${Side.Receive} | ${BTC}    | ${LN}     | ${SHA256}    | ${LN}
        ${Side.Receive} | ${LN}     | ${BTC}    | ${SHA256}    | ${BTC}
        ${Side.Send}    | ${BTC}    | ${LN}     | ${BTC}       | ${SHA256}
        ${Side.Send}    | ${SHA256} | ${BTC}    | ${SHA256}    | ${BTC}
        ${Side.Send}    | ${SHA256} | ${LN}     | ${SHA256}    | ${LN}
        ${Side.Receive} | ${LN}     | ${SHA256} | ${LN}        | ${SHA256}
    `(
        "picking on the $side side: $from > $to becomes $expectedFrom > $expectedTo",
        ({ side, from, to, expectedFrom, expectedTo }) => {
            const result = findRoutablePair(
                pairs,
                new Pair(pairs, from, to),
                side,
                assets,
            );

            expect(result.isRoutable).toBe(true);
            expect(result.fromAsset).toEqual(expectedFrom);
            expect(result.toAsset).toEqual(expectedTo);
        },
    );

    test("leaves the pick as it is when no pairs are loaded", () => {
        const picked = new Pair(undefined, LN, BTC);

        expect(findRoutablePair(undefined, picked, Side.Send, assets)).toBe(
            picked,
        );
    });
});
