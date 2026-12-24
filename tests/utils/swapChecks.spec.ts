import type * as BoltzClientModule from "boltz-swaps/client";
import { Explorer } from "boltz-swaps/types";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { config } from "../../src/config";
import { BTC, SHA256 } from "../../src/consts/Assets";
import type * as OwnNodesModule from "../../src/utils/ownNodes";
import { OwnNodeError } from "../../src/utils/ownNodes";
import {
    SwapCheckError,
    SwapCheckProgress,
    SwapCheckWait,
    assertChainSwapTimeLimits,
    assertProviderLockupClaimable,
    chainSwapTimeLimits,
    checkChainSwapTimeLimits,
    claimFeeTerms,
    claimFeeTooHighMessage,
    confirmationsNeeded,
    lockupConfirmations,
    maxRefundWaitHours,
    minBlocksLeftToClaim,
    minClaimWindowMinutes,
    ownNodeLockupProblem,
    paceMinutesPerBlock,
    providerLockupProblem,
    usualMinutesPerBlock,
} from "../../src/utils/swapChecks";
import type { ChainSwap } from "../../src/utils/swapCreator";

const { ownHeight, ownOutput, ownFeeRate, providerHeights } = vi.hoisted(
    () => ({
        ownHeight: vi.fn<(asset: string) => Promise<number>>(),
        ownFeeRate: vi.fn<(asset: string) => Promise<number>>(),
        ownOutput: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
        providerHeights: vi.fn<() => Promise<Record<string, number>>>(),
    }),
);

// SwapSha B4 (D67): the own nodes and the provider's heights are stood in
// for; everything else of both modules is the real thing
vi.mock("../../src/utils/ownNodes", async () => {
    const actual = await vi.importActual<typeof OwnNodesModule>(
        "../../src/utils/ownNodes",
    );
    return {
        ...actual,
        getOwnNodeHeight: ownHeight,
        getOwnNodeOutput: ownOutput,
        getOwnNodeFeeRate: ownFeeRate,
    };
});

vi.mock("../../packages/boltz-swaps/src/client.ts", async () => {
    const actual = await vi.importActual<typeof BoltzClientModule>(
        "../../packages/boltz-swaps/src/client.ts",
    );
    return {
        ...actual,
        getChainHeights: providerHeights,
    };
});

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
    test("the limits of Dec 12 as changed by the review of Dec 18, and the D30 pace limits", () => {
        expect(minClaimWindowMinutes).toEqual(30);
        // H1: the refund may be up to four days off, at the usual pace
        expect(maxRefundWaitHours).toEqual(96);
        expect(usualMinutesPerBlock).toEqual(10);
        // M4: more room to claim, and two confirmations on the BLAKE2b chain
        expect(minBlocksLeftToClaim).toEqual(4);
        expect(lockupConfirmations).toEqual({ [BTC]: 2, [SHA256]: 1 });
        expect(confirmationsNeeded("something else")).toEqual(2);
        expect(paceMinutesPerBlock).toEqual({
            [BTC]: { fastest: 3, slowest: 20 },
            [SHA256]: { fastest: 4, slowest: 20 },
        });
    });

    describe("time limits before paying", () => {
        test("the terms before Dec 18: 36 minutes and 15 hours for Spamcoin to BTC", () => {
            expect(chainSwapTimeLimits(spamcoinToBtc(), heights)).toEqual({
                claimBlocks: 12,
                refundBlocks: 90,
                claimMinutes: 36,
                refundHours: 15,
            });
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(), heights),
            ).not.toThrow();
        });

        test("the terms before Dec 18: 48 minutes and 20 hours for BTC to Spamcoin", () => {
            expect(chainSwapTimeLimits(btcToSpamcoin(), heights)).toEqual({
                claimBlocks: 12,
                refundBlocks: 120,
                claimMinutes: 48,
                refundHours: 20,
            });
            expect(() =>
                checkChainSwapTimeLimits(btcToSpamcoin(), heights),
            ).not.toThrow();
        });

        // H1: the provider's leg is 18 blocks, the user's outlasts it under
        // a tenfold swing of the BLAKE2b chain's pace
        test("the terms from Dec 18 pass: 18 blocks to claim, 450 or 360 to the refund", () => {
            expect(
                chainSwapTimeLimits(spamcoinToBtc(18, 450), heights),
            ).toEqual({
                claimBlocks: 18,
                refundBlocks: 450,
                claimMinutes: 54,
                refundHours: 75,
            });
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(18, 450), heights),
            ).not.toThrow();
            expect(
                chainSwapTimeLimits(btcToSpamcoin(18, 360), heights),
            ).toEqual({
                claimBlocks: 18,
                refundBlocks: 360,
                claimMinutes: 72,
                refundHours: 60,
            });
            expect(() =>
                checkChainSwapTimeLimits(btcToSpamcoin(18, 360), heights),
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

        test("refuses a refund that would take more than 96 hours at the usual pace", () => {
            // 577 Spamcoin blocks at 10 minutes: over 96 hours
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(12, 577), heights),
            ).toThrow("at most 96 hours");
            // 576 blocks: exactly 96 hours
            expect(() =>
                checkChainSwapTimeLimits(spamcoinToBtc(12, 576), heights),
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
    // Review finding L10 (Dec 18)
    describe("on mainnet without own nodes", () => {
        const network = config.network;
        const swap = spamcoinToBtc() as unknown as ChainSwap;
        const refusal =
            "not set up with its own nodes for both chains, so it cannot check this swap's time limits itself";

        beforeEach(() => {
            providerHeights.mockReset();
            config.network = "mainnet";
        });
        afterEach(() => {
            config.network = network;
        });

        test("no swap is paid on the provider's word for the heights", async () => {
            await expect(assertChainSwapTimeLimits(swap)).rejects.toThrow(
                refusal,
            );
            expect(providerHeights).not.toHaveBeenCalled();
        });

        test("and no claim is made on it", async () => {
            await expect(
                assertProviderLockupClaimable(swap, "00"),
            ).rejects.toThrow(refusal);
            expect(providerHeights).not.toHaveBeenCalled();
        });
    });

    // SwapSha B4 (D36 item 2, D67)
    describe("with the install's own nodes", () => {
        const configured = {
            [BTC]: config.assets![BTC].blockExplorerApis,
            [SHA256]: config.assets![SHA256].blockExplorerApis,
        };
        const network = config.network;
        const ownNode = (asset: string) => [
            {
                id: Explorer.Esplora,
                normal: `https://start9.example/chain/${asset}`,
            },
        ];
        const notInSync =
            "Your SHA-256 node is not in sync: it is 10 blocks behind.";

        beforeEach(() => {
            ownHeight.mockReset();
            ownOutput.mockReset();
            providerHeights.mockReset();
            config.assets![BTC].blockExplorerApis = ownNode(BTC);
            config.assets![SHA256].blockExplorerApis = ownNode(SHA256);
        });

        afterEach(() => {
            config.assets![BTC].blockExplorerApis = configured[BTC];
            config.assets![SHA256].blockExplorerApis = configured[SHA256];
            config.network = network;
        });

        describe("time limits before paying", () => {
            const swap = spamcoinToBtc() as unknown as ChainSwap;

            beforeEach(() => {
                // the limits are enforced on mainnet only
                config.network = "mainnet";
            });

            test("takes both heights from the own nodes, none from the provider", async () => {
                ownHeight.mockImplementation((asset) =>
                    Promise.resolve(heights[asset as keyof typeof heights]),
                );

                await expect(
                    assertChainSwapTimeLimits(swap),
                ).resolves.toBeUndefined();
                expect(ownHeight).toHaveBeenCalledWith(SHA256);
                expect(ownHeight).toHaveBeenCalledWith(BTC);
                expect(providerHeights).not.toHaveBeenCalled();
            });

            test("judges the limits by the own nodes' heights", async () => {
                // 11 blocks further on the BTC node: 1 block left to claim
                ownHeight.mockImplementation((asset) =>
                    Promise.resolve(
                        heights[asset as keyof typeof heights] +
                            (asset === BTC ? 11 : 0),
                    ),
                );

                await expect(assertChainSwapTimeLimits(swap)).rejects.toThrow(
                    /would leave 1 Bitcoin \(BLAKE2b\) blocks to claim/,
                );
            });

            test("stops and waits when a node is not in sync", async () => {
                ownHeight.mockImplementation((asset) =>
                    asset === SHA256
                        ? Promise.reject(new OwnNodeError(notInSync, 503))
                        : Promise.resolve(heights[BTC]),
                );

                const error = await assertChainSwapTimeLimits(swap).catch(
                    (e: unknown) => e,
                );
                expect(error).toBeInstanceOf(SwapCheckWait);
                expect((error as Error).message).toEqual(
                    `${notInSync} No new swap is started until both of your nodes answer and are in sync.`,
                );
                expect(providerHeights).not.toHaveBeenCalled();
            });

            test("off mainnet, asks the provider where an own node is missing", async () => {
                config.network = network;
                config.assets![SHA256].blockExplorerApis = undefined;
                providerHeights.mockResolvedValue(heights);

                await expect(
                    assertChainSwapTimeLimits(swap),
                ).resolves.toBeUndefined();
                expect(providerHeights).toHaveBeenCalledTimes(1);
                expect(ownHeight).not.toHaveBeenCalled();
            });

            test("on mainnet, one own node is not enough (review L10)", async () => {
                config.assets![SHA256].blockExplorerApis = undefined;

                await expect(assertChainSwapTimeLimits(swap)).rejects.toThrow(
                    "not set up with its own nodes for both chains",
                );
                expect(providerHeights).not.toHaveBeenCalled();
                expect(ownHeight).not.toHaveBeenCalled();
            });
        });

        // Review finding M1 (Dec 18)
        describe("the fee of the claim", () => {
            const swap = { assetReceive: BTC, receiveAmount: 49_445 };

            beforeEach(() => {
                ownFeeRate.mockReset();
            });

            test("the rate is the own node's, the limit 2% of the amount", async () => {
                ownFeeRate.mockResolvedValue(3);
                await expect(claimFeeTerms(swap)).resolves.toEqual({
                    feePerVbyte: 3,
                    maxExtraFee: 988,
                });
                expect(ownFeeRate).toHaveBeenCalledWith(BTC);
            });

            test("a node that does not answer: the claim waits", async () => {
                ownFeeRate.mockRejectedValue(
                    new OwnNodeError("Your BLAKE2b node did not answer.", 503),
                );
                await expect(claimFeeTerms(swap)).rejects.toThrow(
                    SwapCheckWait,
                );
            });

            // Third review, P4 (Dec 20)
            test("a node with no rate to give: its minimum, not a wait", async () => {
                ownFeeRate.mockRejectedValue(
                    new OwnNodeError("Your node gave no fee rate.", 502, 1.5),
                );
                await expect(claimFeeTerms(swap)).resolves.toEqual({
                    feePerVbyte: 1.5,
                    maxExtraFee: 988,
                });
            });

            test("off mainnet without an own node there are no terms", async () => {
                config.assets![BTC].blockExplorerApis = undefined;
                await expect(claimFeeTerms(swap)).resolves.toBeUndefined();
                expect(ownFeeRate).not.toHaveBeenCalled();
            });

            test("on mainnet without an own node there is no claim", async () => {
                config.network = "mainnet";
                config.assets![BTC].blockExplorerApis = undefined;
                const attempt = claimFeeTerms(swap);
                await expect(attempt).rejects.toThrow(SwapCheckError);
                await expect(attempt).rejects.toThrow(
                    "cannot tell what the claim has to pay in fees",
                );
            });

            test("beyond the limit, the words say that nothing was given away", () => {
                const message = claimFeeTooHighMessage(BTC, 1_500, 988);
                expect(message).toContain(
                    "claiming would cost 1500 sats more than this swap set aside",
                );
                expect(message).toContain("at most 988 sats (2%) more");
                expect(message).toContain(
                    "Nothing has been given to the provider",
                );
            });
        });

        describe("the provider's lockup on the own node", () => {
            const script = "0014751e76e8199196d454941c45d1b3a323f1433bd6";
            const ok = {
                asset: BTC,
                output: {
                    value: 49_445,
                    scriptPubKey: script,
                    confirmations: 2,
                },
                script,
                promisedAmount: 49_445,
            };

            // M4: one confirmation is not enough on the BLAKE2b chain
            test("waits for a second confirmation on the BLAKE2b chain, not on the SHA-256 chain", () => {
                const once = { ...ok.output, confirmations: 1 };
                const problem = ownNodeLockupProblem({ ...ok, output: once });
                expect(problem?.kind).toEqual("wait");
                expect(problem?.message).toContain(
                    "has 1 of the 2 confirmations this page waits for",
                );
                expect(
                    ownNodeLockupProblem({
                        ...ok,
                        asset: SHA256,
                        output: once,
                    }),
                ).toBeUndefined();
            });

            test("claimable: in a block, paying the address in full", () => {
                expect(ownNodeLockupProblem(ok)).toBeUndefined();
                expect(
                    ownNodeLockupProblem({
                        ...ok,
                        output: {
                            ...ok.output,
                            value: 50_000,
                            confirmations: 3,
                            scriptPubKey: script.toUpperCase(),
                        },
                    }),
                ).toBeUndefined();
                expect(
                    ownNodeLockupProblem({ ...ok, promisedAmount: 0 }),
                ).toBeUndefined();
            });

            test("waits while the node does not show it in a block", () => {
                for (const output of [
                    undefined,
                    { ...ok.output, confirmations: 0 },
                ]) {
                    const problem = ownNodeLockupProblem({ ...ok, output });
                    expect(problem?.kind).toEqual("wait");
                    expect(problem?.message).toContain(
                        "Your Bitcoin (BLAKE2b) node does not show the provider's lockup in a block yet",
                    );
                }
            });

            test("refuses when the node shows another script or less than promised", () => {
                const otherScript = ownNodeLockupProblem({
                    ...ok,
                    output: { ...ok.output, scriptPubKey: "5120aa" },
                });
                expect(otherScript?.kind).toEqual("refuse");
                expect(otherScript?.message).toContain(
                    "does not pay this swap's address",
                );

                const less = ownNodeLockupProblem({
                    ...ok,
                    output: { ...ok.output, value: 49_000 },
                });
                expect(less?.kind).toEqual("refuse");
                expect(less?.message).toContain(
                    "holds 49000 sats, less than the 49445 it promised",
                );
            });
        });

        describe("before the page claims", () => {
            // A transaction with two outputs, the second paying 49,445 sats
            // to the lockup address below (made with @scure/btc-signer for
            // regtest, the network the tests run on)
            const lockupAddress =
                "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080";
            const lockupScript = "0014751e76e8199196d454941c45d1b3a323f1433bd6";
            const lockupTx =
                "020000000111111111111111111111111111111111111111111111111111111111111111110000000000ffffffff02e803000000000000225120da4710964f7852695de2da025290e24af6d8c281de5a0b902b7135fd9fd74d2125c1000000000000160014751e76e8199196d454941c45d1b3a323f1433bd600000000";
            const lockupTxId =
                "2c709e81423432165a0e094feb9d7854e208d378e476898546f43eae87d938ed";

            const swap = {
                id: "swap-1",
                assetSend: SHA256,
                assetReceive: BTC,
                claimDetails: {
                    lockupAddress,
                    amount: 49_445,
                    timeoutBlockHeight: heights[BTC] + 12,
                },
            } as unknown as ChainSwap;
            const onNode = {
                txid: lockupTxId,
                vout: 1,
                value: 49_445,
                scriptPubKey: lockupScript,
                confirmations: 2,
                height: heights[BTC],
            };

            beforeEach(() => {
                ownHeight.mockResolvedValue(heights[BTC]);
                ownOutput.mockResolvedValue(onNode);
            });

            test("claims once the own node shows the lockup in a block", async () => {
                await expect(
                    assertProviderLockupClaimable(swap, lockupTx),
                ).resolves.toBeUndefined();

                // confirmed outputs only, under the ID worked out from the bytes
                expect(ownOutput).toHaveBeenCalledTimes(1);
                expect(ownOutput).toHaveBeenCalledWith(BTC, lockupTxId, 1);
                expect(ownHeight).toHaveBeenCalledWith(BTC);
                expect(providerHeights).not.toHaveBeenCalled();
            });

            // Dec 21: a wait for confirmations says how many there are, so
            // the swap's page can show it as progress
            test.each([
                [undefined, 0],
                [{ ...onNode, confirmations: 1 }, 1],
            ])(
                "a lockup still confirming is progress, with its count (%#)",
                async (output, confirmations) => {
                    ownOutput.mockResolvedValue(output);

                    const error = await assertProviderLockupClaimable(
                        swap,
                        lockupTx,
                    ).catch((e: unknown) => e);
                    expect(error).toBeInstanceOf(SwapCheckProgress);
                    expect(error).toBeInstanceOf(SwapCheckWait);
                    expect(error).toMatchObject({ confirmations, needed: 2 });
                },
            );

            test("a node that cannot say is a wait, but not progress", async () => {
                ownOutput.mockRejectedValue(
                    new OwnNodeError("Your BTC (BLAKE2b) node is down.", 502),
                );

                const error = await assertProviderLockupClaimable(
                    swap,
                    lockupTx,
                ).catch((e: unknown) => e);
                expect(error).toBeInstanceOf(SwapCheckWait);
                expect(error).not.toBeInstanceOf(SwapCheckProgress);
            });

            test("waits while the own node does not show it in a block", async () => {
                ownOutput.mockResolvedValue(undefined);

                const error = await assertProviderLockupClaimable(
                    swap,
                    lockupTx,
                ).catch((e: unknown) => e);
                expect(error).toBeInstanceOf(SwapCheckWait);
                expect((error as Error).message).toContain(
                    "does not show the provider's lockup in a block yet",
                );
            });

            test("waits while the own node cannot say", async () => {
                const down = "Your BTC (BLAKE2b) node is not answering.";
                ownOutput.mockRejectedValue(new OwnNodeError(down, 502));
                const noOutput = await assertProviderLockupClaimable(
                    swap,
                    lockupTx,
                ).catch((e: unknown) => e);
                expect(noOutput).toBeInstanceOf(SwapCheckWait);
                expect((noOutput as Error).message).toEqual(down);

                ownHeight.mockRejectedValue(new OwnNodeError(down, 502));
                const noHeight = await assertProviderLockupClaimable(
                    swap,
                    lockupTx,
                ).catch((e: unknown) => e);
                expect(noHeight).toBeInstanceOf(SwapCheckWait);
            });

            test("refuses for good when the own node shows less than promised", async () => {
                ownOutput.mockResolvedValue({ ...onNode, value: 40_000 });

                const error = await assertProviderLockupClaimable(
                    swap,
                    lockupTx,
                ).catch((e: unknown) => e);
                expect(error).toBeInstanceOf(SwapCheckError);
                expect(error).not.toBeInstanceOf(SwapCheckWait);
                expect((error as Error).message).toContain(
                    "holds 40000 sats, less than the 49445 it promised",
                );
            });

            test("refuses for good with too few blocks left, without asking for the output", async () => {
                ownHeight.mockResolvedValue(heights[BTC] + 11);

                const error = await assertProviderLockupClaimable(
                    swap,
                    lockupTx,
                ).catch((e: unknown) => e);
                expect(error).toBeInstanceOf(SwapCheckError);
                expect(error).not.toBeInstanceOf(SwapCheckWait);
                expect((error as Error).message).toContain("Only 1 ");
                expect(ownOutput).not.toHaveBeenCalled();
            });

            test("without an own node, the provider's height and no output check", async () => {
                config.assets![BTC].blockExplorerApis = undefined;
                providerHeights.mockResolvedValue(heights);

                await expect(
                    assertProviderLockupClaimable(swap, lockupTx),
                ).resolves.toBeUndefined();
                expect(ownHeight).not.toHaveBeenCalled();
                expect(ownOutput).not.toHaveBeenCalled();
            });
        });
    });
});
