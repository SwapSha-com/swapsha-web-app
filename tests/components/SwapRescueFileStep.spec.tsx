import { fireEvent, render, screen } from "@solidjs/testing-library";
import { SwapType } from "boltz-swaps/types";
import { beforeEach, describe, expect, test, vi } from "vitest";

import SwapRescueFileStep from "../../src/components/SwapRescueFileStep";
import type { ChainSwap } from "../../src/utils/swapCreator";

// SwapSha B5 (D68): the step before the page shows where to pay

const { downloadJson, notify, modifySwap } = vi.hoisted(() => ({
    downloadJson: vi.fn<(...args: unknown[]) => void>(),
    notify: vi.fn<(...args: unknown[]) => void>(),
    modifySwap:
        vi.fn<
            (
                id: string,
                mutator: (swap: Record<string, unknown>) => void,
            ) => Promise<unknown>
        >(),
}));

vi.mock("../../src/utils/download", () => ({ downloadJson }));

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string) => key,
        notify,
    }),
}));

vi.mock("../../src/hooks/useModifySwap", () => ({
    useModifySwap: () => modifySwap,
}));

const details = (tag: string) => ({
    swapTree: {
        claimLeaf: { version: 192, output: `${tag}01` },
        refundLeaf: { version: 192, output: `${tag}02` },
    },
    lockupAddress: `bc1p${tag}`,
    serverPublicKey: `02${tag}`,
    timeoutBlockHeight: 985_979,
    amount: 200_000,
});

const swap = {
    id: "swap-1",
    type: SwapType.Chain,
    date: 1_797_115_606_123,
    assetSend: "BTC",
    assetReceive: "SHA256",
    preimage: "11".repeat(32),
    claimAddress: "bc1qclaimaddress",
    claimPrivateKeyIndex: 7,
    refundPrivateKeyIndex: 8,
    lockupDetails: details("aa"),
    claimDetails: details("bb"),
} as unknown as ChainSwap;

describe("SwapRescueFileStep (D68)", () => {
    beforeEach(() => {
        downloadJson.mockReset();
        notify.mockReset();
        modifySwap.mockReset();
        modifySwap.mockResolvedValue(null);
    });

    test("saves the file, then marks the swap so the page moves on", async () => {
        render(() => <SwapRescueFileStep swap={swap} />);

        expect(downloadJson).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId("save-swap-rescue-file"));

        await vi.waitFor(() => expect(modifySwap).toHaveBeenCalledTimes(1));
        expect(downloadJson).toHaveBeenCalledTimes(1);
        expect(downloadJson.mock.calls[0][0]).toEqual(
            "swapsha-swap-swap-1-DO-NOT-DELETE",
        );

        const [id, mutator] = modifySwap.mock.calls[0];
        expect(id).toEqual("swap-1");
        const stored: Record<string, unknown> = {};
        mutator(stored);
        expect(stored).toEqual({ rescueFileSaved: true });
        expect(notify).not.toHaveBeenCalled();
    });

    // B5 stage 2: the page that reads the file is offered beside it
    test("offers the offline rescue page with the file", () => {
        render(() => <SwapRescueFileStep swap={swap} />);

        const link = screen.getByTestId("offline-rescue-download");
        expect(link.getAttribute("href")).toEqual("/rescue.html");
        expect(link.getAttribute("download")).toEqual(
            "swapsha-offline-rescue.html",
        );
        expect(screen.getByTestId("offline-rescue").textContent).toContain(
            "offline_rescue_with_file",
        );
        expect(downloadJson).not.toHaveBeenCalled();
        expect(modifySwap).not.toHaveBeenCalled();
    });

    test("does not mark the swap when the file could not be saved", async () => {
        downloadJson.mockImplementation(() => {
            throw new Error("download blocked");
        });
        render(() => <SwapRescueFileStep swap={swap} />);

        fireEvent.click(screen.getByTestId("save-swap-rescue-file"));

        await vi.waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
        expect(notify.mock.calls[0][0]).toEqual("error");
        expect(modifySwap).not.toHaveBeenCalled();
    });
});
