import { render, screen } from "@solidjs/testing-library";
import { describe, expect, test, vi } from "vitest";

import RescueWithFile from "../../src/pages/RescueWithFile";

// SwapSha B5 stage 2b (D68): the rescue form inside the swap page. What the
// form does is tested in tests/rescue; here only that the swap page puts it
// up, apart from its own styles, with the own nodes and the browser's key.

const { rescueFile } = vi.hoisted(() => ({
    rescueFile: vi.fn<() => { mnemonic: string } | null>(),
}));

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({ rescueFile }),
}));

vi.mock("../../src/utils/ownNodes", () => ({
    getOwnNodeFeeRate: vi.fn(),
    getOwnNodeHeight: vi.fn(),
    getOwnNodeTransaction: vi.fn(),
    scanOwnNodeAddress: vi.fn(),
    sendOwnNodeTransaction: vi.fn(),
}));

const form = () => {
    const shadow = screen.getByTestId("rescue-with-file-form").shadowRoot;
    expect(shadow).not.toBeNull();
    return shadow!;
};

describe("RescueWithFile (D68)", () => {
    test("puts the rescue form up in a shadow root, with the nodes' parts shown", () => {
        rescueFile.mockReturnValue({
            mnemonic:
                "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
        });
        render(() => <RescueWithFile />);

        const shadow = form();
        expect(shadow.getElementById("step-1")?.hidden).toEqual(false);
        expect(shadow.getElementById("not-started")?.hidden).toEqual(true);
        expect(shadow.getElementById("find-row")?.hidden).toEqual(false);
        expect(shadow.getElementById("send-row")?.hidden).toEqual(false);
        expect(shadow.getElementById("intro-online")?.hidden).toEqual(false);
        expect(shadow.getElementById("own-key-row")?.hidden).toEqual(false);
        // Its style came with it, and its script did not
        expect(shadow.querySelector("style")).not.toBeNull();
        expect(shadow.querySelector("script")).toBeNull();
        // The swap page's own document holds none of the form
        expect(document.getElementById("step-1")).toBeNull();
        // The browser's key is offered, never shown
        expect(shadow.innerHTML).not.toContain("abandon");
    });

    test("offers no browser key where the browser holds none", () => {
        rescueFile.mockReturnValue(null);
        render(() => <RescueWithFile />);

        expect(form().getElementById("own-key-row")?.hidden).toEqual(true);
    });
});
