import { fireEvent, render, screen } from "@solidjs/testing-library";

import Asset from "../../src/components/Asset";
import { BTC, LN, SHA256 } from "../../src/consts/Assets";
import { AssetSelection, Side } from "../../src/consts/Enums";
import { TestComponent, contextWrapper, signals } from "../helper";

describe("Asset", () => {
    test("should open the asset selector on click when not disabled", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Asset side={Side.Receive} signal={() => BTC} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        fireEvent.click(screen.getByRole("button"));

        expect(signals.assetSelected()).toEqual(Side.Receive);
        expect(signals.assetSelection()).toEqual(AssetSelection.Asset);
    });

    test("should not open the asset selector when disabled", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Asset
                        side={Side.Receive}
                        signal={() => BTC}
                        disabled={true}
                    />
                </>
            ),
            { wrapper: contextWrapper },
        );

        signals.setAssetSelected("");
        signals.setAssetSelection(null);

        fireEvent.click(screen.getByRole("button"));

        expect(signals.assetSelected()).toEqual("");
        expect(signals.assetSelection()).toBeNull();
    });

    test("should set disabled attribute and no-select class when disabled", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Asset
                        side={Side.Receive}
                        signal={() => LN}
                        disabled={true}
                    />
                </>
            ),
            { wrapper: contextWrapper },
        );

        const button = screen.getByRole("button") as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        expect(button.className).toContain("no-select");
    });

    test("should not set disabled attribute or no-select class when enabled", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Asset side={Side.Receive} signal={() => LN} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        const button = screen.getByRole("button") as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        expect(button.className).not.toContain("no-select");
    });

    // SwapSha (D62)
    test.each`
        asset     | name          | chain
        ${SHA256} | ${"Spamcoin"} | ${"(SHA-256)"}
        ${BTC}    | ${"Bitcoin"}  | ${"(BLAKE2b)"}
    `("shows $name $chain", ({ asset, name, chain }) => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Asset side={Side.Send} signal={() => asset as string} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        const button = screen.getByRole("button");
        expect(button.textContent).toEqual(`${name} ${chain}`);
        expect(screen.getByText(name).className).toEqual("asset-name");
        expect(screen.getByText(chain).className).toEqual("asset-chain");
    });

    test("shows Lightning without a chain", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Asset side={Side.Send} signal={() => LN} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        expect(screen.getByRole("button").textContent).toEqual("LN");
    });

    test("keys the icon by the ticker", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Asset side={Side.Send} signal={() => SHA256} />
                </>
            ),
            { wrapper: contextWrapper },
        );

        expect(screen.getByTestId(`asset-${Side.Send}`).className).toEqual(
            "asset asset-SPM",
        );
    });
});
