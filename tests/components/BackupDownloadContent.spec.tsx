import { fireEvent, render, screen } from "@solidjs/testing-library";
import { beforeEach, describe, expect, test, vi } from "vitest";

import BackupDownloadContent from "../../src/components/BackupDownloadContent";

// SwapSha (Dec 20): the rescue key step must have a way on that needs no
// file download, on every device

const { downloadRescueFile, notify } = vi.hoisted(() => ({
    downloadRescueFile: vi.fn<(...args: unknown[]) => void>(),
    notify: vi.fn<(...args: unknown[]) => void>(),
}));

vi.mock("../../src/utils/backup", () => ({ downloadRescueFile }));

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string) => key,
        rescueFile: () => ({ mnemonic: "not shown here" }),
        notify,
    }),
}));

describe("BackupDownloadContent", () => {
    const onFileDownloaded = vi.fn<() => void>();
    const onMnemonicRequested = vi.fn<() => void>();

    const show = () =>
        render(() => (
            <BackupDownloadContent
                onFileDownloaded={onFileDownloaded}
                onMnemonicRequested={onMnemonicRequested}
            />
        ));

    beforeEach(() => {
        downloadRescueFile.mockReset();
        notify.mockReset();
        onFileDownloaded.mockReset();
        onMnemonicRequested.mockReset();
    });

    test("offers the 12 words on a browser that does not name a phone", () => {
        // The test browser's user agent names no phone, as Tor Browser's
        // does not on a computer
        expect(navigator.userAgent).not.toMatch(/android|iphone|ipad/i);
        show();

        const words = screen.getByTestId("show-mnemonic-backup");
        expect(words.textContent).toEqual("show_rescue_key_instead");
        expect(screen.getByText("download_rescue_key_no_file")).toBeDefined();

        fireEvent.click(words);
        expect(onMnemonicRequested).toHaveBeenCalledTimes(1);
        // Nothing was downloaded on that way
        expect(downloadRescueFile).not.toHaveBeenCalled();
        expect(onFileDownloaded).not.toHaveBeenCalled();
    });

    test("the download goes on to the check of the saved file", () => {
        show();

        fireEvent.click(screen.getByText("download_new_key"));
        expect(downloadRescueFile).toHaveBeenCalledTimes(1);
        expect(onFileDownloaded).toHaveBeenCalledTimes(1);
        expect(notify).not.toHaveBeenCalled();
    });

    test("a download the browser refuses is told, and the step stays", () => {
        downloadRescueFile.mockImplementation(() => {
            throw new Error("download blocked");
        });
        show();

        fireEvent.click(screen.getByText("download_new_key"));
        expect(notify).toHaveBeenCalledTimes(1);
        expect(notify.mock.calls[0][0]).toEqual("error");
        expect(onFileDownloaded).not.toHaveBeenCalled();
        // The 12 words are still there to take
        expect(screen.getByTestId("show-mnemonic-backup")).toBeDefined();
    });
});
