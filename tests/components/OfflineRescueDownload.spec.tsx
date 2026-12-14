import { render, screen } from "@solidjs/testing-library";
import { describe, expect, test, vi } from "vitest";

import OfflineRescueDownload, {
    offlineRescueName,
    offlineRescuePath,
} from "../../src/components/OfflineRescueDownload";

// SwapSha B5 stage 2 (D68): the link that hands out the offline rescue page

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string) => key,
    }),
}));

describe("OfflineRescueDownload (D68)", () => {
    test("is a link the browser saves and the app's router leaves alone", () => {
        render(() => <OfflineRescueDownload />);

        const link = screen.getByTestId("offline-rescue-download");
        expect(link.tagName).toEqual("A");
        expect(link.getAttribute("href")).toEqual(offlineRescuePath);
        expect(link.getAttribute("download")).toEqual(offlineRescueName);
        expect(link.getAttribute("rel")).toEqual("external");
        expect(link.textContent).toEqual("offline_rescue_download");
    });

    test("names the file the install serves", () => {
        expect(offlineRescuePath).toEqual("/rescue.html");
        expect(offlineRescueName).toEqual("swapsha-offline-rescue.html");
    });

    test("explains itself on the Rescue tab", () => {
        render(() => <OfflineRescueDownload />);

        const block = screen.getByTestId("offline-rescue");
        expect(block.querySelector("h3")?.textContent).toEqual(
            "offline_rescue",
        );
        expect(block.textContent).toContain("offline_rescue_explanation");
    });

    test("is short beside a swap's rescue file", () => {
        render(() => <OfflineRescueDownload withSwapFile />);

        const block = screen.getByTestId("offline-rescue");
        expect(block.querySelector("h3")).toBeNull();
        expect(block.textContent).toContain("offline_rescue_with_file");
        expect(block.textContent).not.toContain("offline_rescue_explanation");
    });
});
