import { render, screen } from "@solidjs/testing-library";

import SwapHeader from "../../src/components/SwapHeader";
import { SwapIcons, SwapRoute } from "../../src/components/SwapIcons";
import { BTC, SHA256 } from "../../src/consts/Assets";
import { TestComponent, contextWrapper, globalSignals } from "../helper";

// SwapSha (D62): while a swap runs, its coins are named in words.
describe("SwapIcons", () => {
    test("names the coins of a Spamcoin to Bitcoin swap", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <SwapRoute assets={{ send: SHA256, receive: BTC }} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        expect(screen.getByTestId("swap-route").textContent).toEqual(
            "Spamcoin (SHA-256) to Bitcoin (BLAKE2b)",
        );
    });

    test("names the coins of a Bitcoin to Spamcoin swap", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <SwapRoute assets={{ send: BTC, receive: SHA256 }} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        expect(screen.getByTestId("swap-route").textContent).toEqual(
            "Bitcoin (BLAKE2b) to Spamcoin (SHA-256)",
        );
    });

    test("labels the icons for hover and screen readers", () => {
        const { container } = render(
            () => (
                <>
                    <TestComponent />
                    <SwapIcons assets={{ send: SHA256, receive: BTC }} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        const icons = container.querySelector(".swaplist-asset")!;
        expect(icons.getAttribute("title")).toEqual(
            "Spamcoin (SHA-256) to Bitcoin (BLAKE2b)",
        );
        expect(icons.getAttribute("aria-label")).toEqual(
            "Spamcoin (SHA-256) to Bitcoin (BLAKE2b)",
        );
        expect(container.querySelector('[data-asset="SPM"]')).not.toBeNull();
    });

    test("the swap header shows the coins under the swap ID", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <SwapHeader
                        id="abc"
                        status="transaction.mempool"
                        assets={{ send: SHA256, receive: BTC }}
                    />
                </>
            ),
            { wrapper: contextWrapper },
        );

        expect(screen.getByTestId("swap-route").textContent).toEqual(
            "Spamcoin (SHA-256) to Bitcoin (BLAKE2b)",
        );
    });

    test("sentences name the coin with its chain", () => {
        render(() => <TestComponent />, { wrapper: contextWrapper });

        expect(
            globalSignals.t("refund_address_header", { asset: SHA256 }),
        ).toEqual(
            "Enter a Spamcoin (SHA-256) address to receive your refund on:",
        );
        expect(globalSignals.t("invalid_address", { asset: BTC })).toEqual(
            "Invalid Bitcoin (BLAKE2b) address",
        );
        // Dec 24: what the main button says while the address box is empty
        expect(globalSignals.t("enter_address", { asset: BTC })).toEqual(
            "Enter your Bitcoin (BLAKE2b) address",
        );
        expect(globalSignals.t("enter_address", { asset: SHA256 })).toEqual(
            "Enter your Spamcoin (SHA-256) address",
        );
    });
});
