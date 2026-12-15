import { render, screen } from "@solidjs/testing-library";
import { describe, expect, test, vi } from "vitest";

import RescueWithFileLink, {
    rescueWithFilePath,
} from "../../src/components/RescueWithFileLink";

// SwapSha B5 stage 2b (D68): the way from the Rescue tab to the rescue form

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string) => key,
    }),
}));

describe("RescueWithFileLink (D68)", () => {
    test("leads to the rescue form, inside the app", () => {
        render(() => <RescueWithFileLink />);

        const link = screen.getByTestId("rescue-with-file-open");
        expect(rescueWithFilePath).toEqual("/rescue/file");
        expect(link.getAttribute("href")).toEqual(rescueWithFilePath);
        // The app's router takes a plain link; nothing marks it as a file
        expect(link.hasAttribute("download")).toEqual(false);
        expect(link.hasAttribute("rel")).toEqual(false);
        expect(link.textContent).toEqual("rescue_with_file_open");
    });

    test("says what the form is for", () => {
        render(() => <RescueWithFileLink />);

        const block = screen.getByTestId("rescue-with-file");
        expect(block.querySelector("h3")?.textContent).toEqual(
            "rescue_with_file",
        );
        expect(block.textContent).toContain("rescue_with_file_explanation");
    });
});
