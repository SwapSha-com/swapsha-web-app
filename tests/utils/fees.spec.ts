import { Explorer } from "boltz-swaps/types";
import { afterEach, beforeEach, vi } from "vitest";

import { config } from "../../src/config";
import { BTC, SHA256 } from "../../src/consts/Assets";
import {
    getFeeEstimationsFailover,
    maxProviderFee,
} from "../../src/utils/fees";

const mockGetFeeEstimationsFromBoltz = vi.fn();
const mockGetFeeEstimationsFromBlockchain = vi.fn();

vi.mock("../../packages/boltz-swaps/src/client.ts", () => ({
    getFeeEstimations: () => mockGetFeeEstimationsFromBoltz() as unknown,
}));

vi.mock("../../src/utils/blockchain", () => ({
    getFeeEstimations: (api: unknown) =>
        mockGetFeeEstimationsFromBlockchain(api) as unknown,
}));

// SwapSha B4 (D67): the own node's rate first, the provider's estimate only
// where no own node is set up or it cannot say
describe("fees", () => {
    describe("getFeeEstimationsFailover", () => {
        // The tests run without own nodes (.env.test), so BTC gets one here;
        // SHA256 stays without
        const configuredApis = config.assets![BTC].blockExplorerApis;
        const ownNode = {
            id: Explorer.Esplora,
            normal: "https://node.example",
        };

        beforeEach(() => {
            mockGetFeeEstimationsFromBoltz.mockReset();
            mockGetFeeEstimationsFromBlockchain.mockReset();
            config.assets![BTC].blockExplorerApis = [ownNode];
        });

        afterEach(() => {
            config.assets![BTC].blockExplorerApis = configuredApis;
        });

        test("prefers the own node", async () => {
            mockGetFeeEstimationsFromBlockchain.mockResolvedValue(5.55);
            mockGetFeeEstimationsFromBoltz.mockResolvedValue({ [BTC]: 21.21 });

            expect(await getFeeEstimationsFailover(BTC)).toEqual(5.55);
            expect(mockGetFeeEstimationsFromBlockchain).toHaveBeenCalledWith(
                ownNode,
            );
            expect(mockGetFeeEstimationsFromBoltz).not.toHaveBeenCalled();
        });

        test("applies the floor to the own node's rate", async () => {
            mockGetFeeEstimationsFromBlockchain.mockResolvedValue(1);

            expect(await getFeeEstimationsFailover(BTC)).toEqual(2);
        });

        test("uses the provider's estimate when the own node cannot say", async () => {
            mockGetFeeEstimationsFromBlockchain.mockRejectedValue(
                new Error("node down"),
            );
            mockGetFeeEstimationsFromBoltz.mockResolvedValue({ [BTC]: 4.4 });

            expect(await getFeeEstimationsFailover(BTC)).toEqual(4.4);
            expect(mockGetFeeEstimationsFromBlockchain).toHaveBeenCalledTimes(
                1,
            );
            expect(mockGetFeeEstimationsFromBoltz).toHaveBeenCalledTimes(1);
        });

        test("uses the provider's estimate where no own node is set up", async () => {
            mockGetFeeEstimationsFromBoltz.mockResolvedValue({ [SHA256]: 7 });

            expect(await getFeeEstimationsFailover(SHA256)).toEqual(7);
            expect(mockGetFeeEstimationsFromBlockchain).not.toHaveBeenCalled();
        });

        // SwapSha (D60)
        test.each`
            providerFee | expectedFee
            ${1}        | ${2}
            ${1.1}      | ${2}
            ${4.4}      | ${4.4}
        `(
            "applies the floor to the provider's estimate $providerFee",
            async ({ providerFee, expectedFee }) => {
                mockGetFeeEstimationsFromBoltz.mockResolvedValue({
                    [SHA256]: providerFee as number,
                });

                expect(await getFeeEstimationsFailover(SHA256)).toEqual(
                    expectedFee,
                );
            },
        );

        test("caps the provider's estimate", async () => {
            expect(maxProviderFee).toEqual(50);
            mockGetFeeEstimationsFromBoltz.mockResolvedValue({
                [SHA256]: 10_000,
            });

            expect(await getFeeEstimationsFailover(SHA256)).toEqual(50);
        });

        test("skips an invalid answer and tries the next address", async () => {
            config.assets![BTC].blockExplorerApis = [
                { id: Explorer.Mempool, normal: "https://one.example" },
                { id: Explorer.Esplora, normal: "https://two.example" },
            ];
            mockGetFeeEstimationsFromBlockchain
                .mockResolvedValueOnce("invalid" as unknown as number)
                .mockResolvedValueOnce(3);

            expect(await getFeeEstimationsFailover(BTC)).toEqual(3);
            expect(mockGetFeeEstimationsFromBlockchain).toHaveBeenCalledTimes(
                2,
            );
            expect(mockGetFeeEstimationsFromBoltz).not.toHaveBeenCalled();
        });

        test("throws when neither the own node nor the provider gives a rate", async () => {
            mockGetFeeEstimationsFromBlockchain.mockRejectedValue(
                new Error("node down"),
            );
            mockGetFeeEstimationsFromBoltz.mockRejectedValue(
                new Error("provider down"),
            );

            await expect(getFeeEstimationsFailover(BTC)).rejects.toThrow(
                /could not get a fee rate for BTC/,
            );
        });

        test("throws when the provider has no estimate for the coin", async () => {
            mockGetFeeEstimationsFromBoltz.mockResolvedValue({ [BTC]: 3 });

            await expect(getFeeEstimationsFailover(SHA256)).rejects.toThrow(
                /no estimate for SHA256/,
            );
        });
    });
});
