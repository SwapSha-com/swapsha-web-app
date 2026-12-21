import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
    blobAddressLifetimeMs,
    download,
    downloadJson,
} from "../../src/utils/download";

// SwapSha (Dec 20): how a file is handed to the browser. A tester's Tor
// Browser closed where the old way opened a new tab on a data: address.

type Clicked = {
    name: string;
    address: string | null;
    target: string;
    inPage: boolean;
};

const blobAddress = "blob:swapsha-test";

describe("download", () => {
    const clicked: Clicked[] = [];
    const blobs: Blob[] = [];
    const createObjectURL = vi.fn<(blob: Blob) => string>();
    const revokeObjectURL = vi.fn<(address: string) => void>();

    const setCreateObjectURL = (value: unknown) => {
        Object.defineProperty(URL, "createObjectURL", {
            configurable: true,
            writable: true,
            value,
        });
    };
    const withBlobAddresses = () => setCreateObjectURL(createObjectURL);
    // Set to nothing, not deleted: the test browser's URL falls back to
    // Node's own createObjectURL when the property is taken away
    const withoutBlobAddresses = () => setCreateObjectURL(undefined);

    beforeEach(() => {
        vi.useFakeTimers();
        clicked.length = 0;
        blobs.length = 0;
        createObjectURL.mockReset();
        createObjectURL.mockImplementation((blob) => {
            blobs.push(blob);
            return blobAddress;
        });
        revokeObjectURL.mockReset();
        withBlobAddresses();
        Object.defineProperty(URL, "revokeObjectURL", {
            configurable: true,
            writable: true,
            value: revokeObjectURL,
        });
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
            function (this: HTMLAnchorElement) {
                clicked.push({
                    name: this.download,
                    address: this.getAttribute("href"),
                    target: this.target,
                    inPage: document.body.contains(this),
                });
            },
        );
    });

    afterEach(() => {
        // No timer of a test outlives it
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        Reflect.deleteProperty(URL, "createObjectURL");
        Reflect.deleteProperty(URL, "revokeObjectURL");
    });

    test("a file goes out as a Blob behind a link in the page, with no new tab", () => {
        const text = '{"a":1}';
        download("key.json", text);

        expect(clicked).toEqual([
            {
                name: "key.json",
                address: blobAddress,
                target: "",
                inPage: true,
            },
        ]);
        expect(blobs).toHaveLength(1);
        expect(blobs[0].type).toEqual("application/json");
        expect(blobs[0].size).toEqual(new TextEncoder().encode(text).length);
    });

    test("the link is gone from the page afterwards", () => {
        download("key.json", "{}");
        expect(document.querySelectorAll("a[download]")).toHaveLength(0);
    });

    test("and also when the browser refuses the click", () => {
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
            () => {
                throw new Error("download blocked");
            },
        );

        expect(() => download("key.json", "{}")).toThrow("download blocked");
        expect(document.querySelectorAll("a[download]")).toHaveLength(0);
        // The Blob's address is still given back
        vi.advanceTimersByTime(blobAddressLifetimeMs);
        expect(revokeObjectURL).toHaveBeenCalledWith(blobAddress);
    });

    test("the Blob's address is kept while the browser reads it, then given back", () => {
        download("key.json", "{}");

        vi.advanceTimersByTime(blobAddressLifetimeMs - 1);
        expect(revokeObjectURL).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(revokeObjectURL).toHaveBeenCalledTimes(1);
        expect(revokeObjectURL).toHaveBeenCalledWith(blobAddress);
    });

    test("a browser without Blob addresses gets the whole file in the link, still with no new tab", () => {
        withoutBlobAddresses();
        const text = '{"note":"50% of #1 & more", "name":"Zoë"}';

        download("key.json", text);

        expect(createObjectURL).not.toHaveBeenCalled();
        expect(clicked).toHaveLength(1);
        expect(clicked[0].name).toEqual("key.json");
        expect(clicked[0].target).toEqual("");
        expect(clicked[0].inPage).toEqual(true);
        const prefix = "data:application/json;charset=utf-8,";
        expect(clicked[0].address?.startsWith(prefix)).toEqual(true);
        // Nothing of the text is lost on the way, "#" included
        expect(
            decodeURIComponent(clicked[0].address!.slice(prefix.length)),
        ).toEqual(text);
    });

    test("downloadJson names the file .json and writes it readable when asked", () => {
        const content = { id: "swap-1", legs: [1, 2] };

        downloadJson("swapsha-swap-swap-1", content, true);
        downloadJson("swapsha-swap-swap-1", content);

        expect(clicked.map((click) => click.name)).toEqual([
            "swapsha-swap-swap-1.json",
            "swapsha-swap-swap-1.json",
        ]);
        const size = (text: string) => new TextEncoder().encode(text).length;
        expect(blobs.map((blob) => blob.size)).toEqual([
            size(JSON.stringify(content, null, 2)),
            size(JSON.stringify(content)),
        ]);
    });
});
