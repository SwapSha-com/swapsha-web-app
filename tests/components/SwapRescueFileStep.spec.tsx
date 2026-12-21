import { fireEvent, render, screen } from "@solidjs/testing-library";
import { SwapType } from "boltz-swaps/types";
import { beforeEach, describe, expect, test, vi } from "vitest";

import SwapRescueFileStep, {
    swapRescueFileText,
} from "../../src/components/SwapRescueFileStep";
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

    // Dec 20 (the operator): where a browser cannot save a file, the file's
    // text is shown to copy; the step is not skipped
    describe("without a download", () => {
        const clipboardWrite = vi.fn<(text: string) => Promise<void>>();
        const setClipboard = (value: unknown) =>
            Object.defineProperty(navigator, "clipboard", {
                configurable: true,
                value,
            });
        const textField = () =>
            screen.getByTestId("swap-rescue-text-field") as HTMLTextAreaElement;
        const status = () =>
            screen.getByTestId("swap-rescue-text-status").textContent;

        beforeEach(() => {
            clipboardWrite.mockReset();
            clipboardWrite.mockResolvedValue(undefined);
            setClipboard({ writeText: clipboardWrite });
        });

        test("the text stays out of sight until it is asked for", () => {
            render(() => <SwapRescueFileStep swap={swap} />);

            expect(screen.queryByTestId("swap-rescue-text")).toBeNull();
            expect(
                screen.getByTestId("show-swap-rescue-text").textContent,
            ).toEqual("swap_rescue_text_show");
        });

        test("shows the file's text: what a saved file would hold, to the letter", () => {
            render(() => <SwapRescueFileStep swap={swap} />);
            fireEvent.click(screen.getByTestId("show-swap-rescue-text"));

            const field = textField();
            expect(field.readOnly).toEqual(true);
            expect(field.value).toEqual(swapRescueFileText(swap));
            expect(JSON.parse(field.value)).toMatchObject({
                id: "swap-1",
                from: "BTC",
                to: "SHA256",
                claimAddress: "bc1qclaimaddress",
                refundDetails: { keyIndex: 8, lockupAddress: "bc1paa" },
                claimDetails: { keyIndex: 7, lockupAddress: "bc1pbb" },
            });
            // No key and no secret: only the secret's hash
            expect(field.value).not.toContain("11".repeat(32));
            // Showing it saves nothing and moves nothing on
            expect(downloadJson).not.toHaveBeenCalled();
            expect(modifySwap).not.toHaveBeenCalled();
            expect(screen.queryByTestId("show-swap-rescue-text")).toBeNull();
        });

        test("copies all of it and says so", async () => {
            render(() => <SwapRescueFileStep swap={swap} />);
            fireEvent.click(screen.getByTestId("show-swap-rescue-text"));
            expect(status()).toEqual("");

            fireEvent.click(screen.getByTestId("copy-swap-rescue-text"));

            await vi.waitFor(() =>
                expect(status()).toEqual("swap_rescue_text_copied"),
            );
            expect(clipboardWrite).toHaveBeenCalledTimes(1);
            expect(clipboardWrite).toHaveBeenCalledWith(
                swapRescueFileText(swap),
            );
            expect(modifySwap).not.toHaveBeenCalled();
        });

        test.each([
            [
                "refuses to copy",
                { writeText: () => Promise.reject(new Error("denied")) },
            ],
            ["has no clipboard", undefined],
        ])(
            "a browser that %s: the text is selected and the page says to copy by hand",
            async (_, clipboard) => {
                setClipboard(clipboard);
                render(() => <SwapRescueFileStep swap={swap} />);
                fireEvent.click(screen.getByTestId("show-swap-rescue-text"));

                fireEvent.click(screen.getByTestId("copy-swap-rescue-text"));

                await vi.waitFor(() =>
                    expect(status()).toEqual("swap_rescue_text_not_copied"),
                );
                const field = textField();
                expect(field.selectionStart).toEqual(0);
                expect(field.selectionEnd).toEqual(field.value.length);
                expect(notify).not.toHaveBeenCalled();
            },
        );

        test("only 'I have saved this text' moves the page on, and nothing is downloaded", async () => {
            render(() => <SwapRescueFileStep swap={swap} />);
            fireEvent.click(screen.getByTestId("show-swap-rescue-text"));
            fireEvent.click(screen.getByTestId("copy-swap-rescue-text"));
            await vi.waitFor(() =>
                expect(status()).toEqual("swap_rescue_text_copied"),
            );
            expect(modifySwap).not.toHaveBeenCalled();

            fireEvent.click(screen.getByTestId("swap-rescue-text-saved"));

            await vi.waitFor(() => expect(modifySwap).toHaveBeenCalledTimes(1));
            const [id, mutator] = modifySwap.mock.calls[0];
            expect(id).toEqual("swap-1");
            const stored: Record<string, unknown> = {};
            mutator(stored);
            expect(stored).toEqual({ rescueFileSaved: true });
            expect(downloadJson).not.toHaveBeenCalled();
        });

        test("a swap whose keys do not come from the rescue key gets no text, and the page says why", () => {
            const foreign = {
                ...swap,
                refundPrivateKeyIndex: undefined,
            } as unknown as ChainSwap;
            render(() => <SwapRescueFileStep swap={foreign} />);

            fireEvent.click(screen.getByTestId("show-swap-rescue-text"));

            expect(notify).toHaveBeenCalledTimes(1);
            expect(notify.mock.calls[0][0]).toEqual("error");
            expect(screen.queryByTestId("swap-rescue-text")).toBeNull();
        });
    });
});
