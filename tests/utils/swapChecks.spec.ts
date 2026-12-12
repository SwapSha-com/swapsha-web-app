import { BTC, SHA256 } from "../../src/consts/Assets";
import {
    SwapCheckError,
    chainSwapTimeLimits,
    checkChainSwapTimeLimits,
    maxRefundWaitHours,
    minBlocksLeftToClaim,
    minClaimWindowMinutes,
    paceMinutesPerBlock,
    providerLockupProblem,
} from "../../src/utils/swapChecks";

// SwapSha B3 (D66): the limits the page holds itself

const heights = { [BTC]: 985_680, [SHA256]: 979_694 };

// Spamcoin to BTC with today's provider terms: the provider's BTC lockup
// times out 12 blocks from now, the user's Spamcoin refund opens after 90
const spamcoinToBtc = (claimBlocks = 12, refundBlocks = 90) => ({
    assetSend: SHA256,
    assetReceive: BTC,
    claimDetails: { timeoutBlockHeight: heights[BTC] + claimBlocks },
    lockupDetails: { timeoutBlockHeight: heights[SHA256] + refundBlocks },
});

// BTC to Spamcoin: 12 Spamcoin blocks to claim, refund after 120 BTC blocks
const btcToSpamcoin = (claimBlocks = 12, refundBlocks = 120) => ({
    assetSend: BTC,
    assetReceive: SHA256,
    claimDetails: { timeoutBlockHeight: heights[SHA256] + claimBlocks },
    lockupDetails: { timeoutBlockHeight: heights[BTC] + refundBlocks },
});

describe("swapChecks (D66)", () => {
    test("the limits chosen on Dec 12, and the D30 pace limits", () => {
        expect(minClaimWindowMinutes).toEqual(30);
        expect(maxRefundWaitHours).toEqual(48);
        expect(minBlocksLeftToClaim).toEqual(2);
        expect(paceMinutesPerBlock).toEqual({
            [BTC]: { fastest: 3, slowest: 20 },
            [SHA256]: { fastest: 4, slowest: 20 },
        });
    });

    describe("time limits before paying", () => {
        test("today's terms: 36 minutes and 30 hours for Spamcoin to BTC", () => {
            expect(chainSwapTimeLimits(spamcoinToBtc(), heights)).toEqual({
                claimBlocks: 12,
                refundBlocks: 90,
                claimMinutes: 36,
                refundHours: 30,
            });
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(), heights),
            ).not.toThrow();
        });

        test("today's terms: 48 minutes and 40 hours for BTC to Spamcoin", () => {
            expect(chainSwapTimeLimits(btcToSpamcoin(), heights)).toEqual({
                claimBlocks: 12,
                refundBlocks: 120,
                claimMinutes: 48,
                refundHours: 40,
            });
            expect(() =>
                checkChainSwapTimeLimits(btcToSpamcoin(), heights),
            ).not.toThrow();
        });

        test("refuses a provider lockup that leaves under 30 minutes to claim", () => {
            // 9 BTC blocks at 3 minutes: 27 minutes
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(9), heights),
            ).toThrow(SwapCheckError);
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(9), heights),
            ).toThrow("at least 30 minutes");
            // 10 blocks: exactly 30 minutes
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(10), heights),
            ).not.toThrow();
        });

        test("refuses a refund that could take more than 48 hours", () => {
            // 145 Spamcoin blocks at 20 minutes: over 48 hours
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(12, 145), heights),
            ).toThrow("at most 48 hours");
            // 144 blocks: exactly 48 hours
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(12, 144), heights),
            ).not.toThrow();
        });

        test("refuses a provider timeout that has passed", () => {
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(-1), heights),
            ).toThrow(SwapCheckError);
        });

        test("refuses a refund time limit that is not in the future", () => {
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(12, 0), heights),
            ).toThrow("not in the future");
        });

        test("refuses when a chain's height is not known", () => {
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(), {
                    [SHA256]: heights[SHA256],
                }),
            ).toThrow("is not known");
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(), {
                    ...heights,
                    [BTC]: Number.NaN,
                }),
            ).toThrow(SwapCheckError);
        });

        test("refuses a coin it holds no block pace for", () => {
            expect(() =>
                checkChainSwapTimeLimits(
                    { ...spamcoinToBtc(), assetReceive: "LTC" },
                    { ...heights, LTC: 100 },
                ),
            ).toThrow("no block pace");
        });
    });

    describe("the provider's lockup, before the page claims", () => {
        const ok = {
            asset: BTC,
            blocksLeft: 5,
            lockedAmount: 48_681,
            promisedAmount: 48_681,
        };

        test("claimable: paid in full with blocks to spare", () => {
            expect(providerLockupProblem(ok)).toBeUndefined();
            expect(
                providerLockupProblem({
                    ...ok,
                    blocksLeft: minBlocksLeftToClaim,
                }),
            ).toBeUndefined();
            expect(
                providerLockupProblem({ ...ok, lockedAmount: 50_000 }),
            ).toBeUndefined();
        });

        test("not claimable with fewer than 2 blocks left", () => {
            expect(providerLockupProblem({ ...ok, blocksLeft: 1 })).toContain(
                "Only 1 Bitcoin (BLAKE2b) block(s) are left",
            );
            expect(providerLockupProblem({ ...ok, blocksLeft: -3 })).toContain(
                "Only 0 ",
            );
        });

        test("not claimable when less was locked than promised", () => {
            expect(
                providerLockupProblem({ ...ok, lockedAmount: 48_000 }),
            ).toContain("less than the 48681 it promised");
        });

        test("not claimable when the lockup does not pay the swap's address", () => {
            expect(
                providerLockupProblem({ ...ok, lockedAmount: undefined }),
            ).toContain("does not pay this swap's address");
        });

        test("a swap with no promised amount yet is judged on the blocks alone", () => {
            expect(
                providerLockupProblem({ ...ok, promisedAmount: 0 }),
            ).toBeUndefined();
        });
    });
});
