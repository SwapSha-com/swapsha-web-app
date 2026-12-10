import { Explorer } from "boltz-swaps/types";
import { afterEach, beforeEach, vi } from "vitest";

import { config } from "../../src/config";
import { BTC, SHA256 } from "../../src/consts/Assets";
import { getFeeEstimationsFailover } from "../../src/utils/fees";

const mockGetFeeEstimationsFromBoltz = vi.fn();
const mockGetFeeEstimationsFromBlockchain = vi.fn();

vi.mock("../../packages/boltz-swaps/src/client.ts", () => ({
    getFeeEstimations: () => mockGetFeeEstimationsFromBoltz() as unknown,
}));

vi.mock("../../src/utils/blockchain", () => ({
    getFeeEstimations: (api: unknown) =>
        mockGetFeeEstimationsFromBlockchain(api) as unknown,
}));

describe("fees", () => {
    describe("getFeeEstimationsFailover", () => {
        // SwapSha has no block explorers configured yet (B4), so these tests
        // give BTC one of their own.
        const configuredApis = config.assets![BTC].blockExplorerApis;

        beforeEach(() => {
            vi.clearAllMocks();
            config.assets![BTC].blockExplorerApis = [
                { id: Explorer.Esplora, normal: "https://esplora.example" },
            ];
        });

        afterEach(() => {
            config.assets![BTC].blockExplorerApis = configuredApis;
        });

        test("should prefer the provider API", async () => {
            const expected = 21.21;
            mockGetFeeEstimationsFromBoltz.mockResolvedValue({
                [BTC]: expected,
            });

            const feeEstimations = await getFeeEstimationsFailover(BTC);
            expect(feeEstimations).toEqual(expected);
            expect(mockGetFeeEstimationsFromBoltz).toHaveBeenCalled();
            expect(mockGetFeeEstimationsFromBlockchain).not.toHaveBeenCalled();
        });

        // SwapSha (D60)
        test.each`
            asset     | providerFee | expectedFee
            ${BTC}    | ${1.1}      | ${2}
            ${SHA256} | ${1}        | ${2}
            ${SHA256} | ${4.4}      | ${4.4}
        `(
            "applies the floor to the provider's $asset estimate $providerFee",
            async ({ asset, providerFee, expectedFee }) => {
                mockGetFeeEstimationsFromBoltz.mockResolvedValue({
                    [asset]: providerFee,
                });

                expect(await getFeeEstimationsFailover(asset)).toEqual(
                    expectedFee,
                );
                expect(
                    mockGetFeeEstimationsFromBlockchain,
                ).not.toHaveBeenCalled();
            },
        );

        test("should fall back to an explorer when the provider API fails", async () => {
            mockGetFeeEstimationsFromBoltz.mockRejectedValue(
                new Error("boltz down"),
            );

            const expected = 5.55;
            mockGetFeeEstimationsFromBlockchain.mockResolvedValue(expected);

            const feeEstimations = await getFeeEstimationsFailover(BTC);
            expect(feeEstimations).toEqual(expected);
            expect(mockGetFeeEstimationsFromBoltz).toHaveBeenCalled();
            expect(mockGetFeeEstimationsFromBlockchain).toHaveBeenCalled();
            expect(mockGetFeeEstimationsFromBlockchain).toHaveBeenCalledWith(
                config.assets![BTC].blockExplorerApis![0],
            );
        });

        test.each`
            asset  | explorerFee | expectedFee
            ${BTC} | ${1}        | ${2}
        `(
            "should apply floor for $asset on explorer fallback",
            async ({ asset, explorerFee, expectedFee }) => {
                mockGetFeeEstimationsFromBoltz.mockRejectedValue(
                    new Error("boltz down"),
                );

                mockGetFeeEstimationsFromBlockchain.mockResolvedValue(
                    explorerFee,
                );

                const feeEstimations = await getFeeEstimationsFailover(asset);
                expect(feeEstimations).toEqual(expectedFee);
            },
        );

        test("should skip invalid explorer response and try next", async () => {
            const originalApis = config.assets![BTC].blockExplorerApis!;
            try {
                config.assets![BTC].blockExplorerApis = [
                    { id: Explorer.Mempool, normal: "https://mempool.example" },
                    { id: Explorer.Esplora, normal: "https://esplora.example" },
                ];

                mockGetFeeEstimationsFromBoltz.mockRejectedValue(
                    new Error("boltz down"),
                );

                mockGetFeeEstimationsFromBlockchain
                    .mockResolvedValueOnce("invalid" as unknown as number)
                    .mockResolvedValueOnce(1);

                const fee = await getFeeEstimationsFailover(BTC);
                expect(fee).toEqual(2);
                expect(
                    mockGetFeeEstimationsFromBlockchain,
                ).toHaveBeenCalledTimes(2);
            } finally {
                config.assets![BTC].blockExplorerApis = originalApis;
            }
        });

        test("should throw when all explorers fail", async () => {
            const originalApis = config.assets![BTC].blockExplorerApis!;
            try {
                config.assets![BTC].blockExplorerApis = [
                    { id: Explorer.Mempool, normal: "https://mempool.example" },
                    { id: Explorer.Esplora, normal: "https://esplora.example" },
                ];

                mockGetFeeEstimationsFromBoltz.mockRejectedValue(
                    new Error("boltz down"),
                );

                mockGetFeeEstimationsFromBlockchain
                    .mockResolvedValueOnce("invalid" as unknown as number)
                    .mockRejectedValueOnce(new Error("explorer error"));

                await expect(getFeeEstimationsFailover(BTC)).rejects.toThrow(
                    /could not get fallback fee estimations/i,
                );
            } finally {
                config.assets![BTC].blockExplorerApis = originalApis;
            }
        });
    });
});
