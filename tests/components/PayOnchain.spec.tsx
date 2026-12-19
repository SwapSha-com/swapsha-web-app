import { fireEvent, render, screen } from "@solidjs/testing-library";
import { SwapType } from "boltz-swaps/types";

import PayOnchain from "../../src/components/PayOnchain";
import { BTC, SHA256 } from "../../src/consts/Assets";
import { Denomination } from "../../src/consts/Enums";
import { TestComponent, contextWrapper, globalSignals } from "../helper";
import { pairs } from "../pairs";

/* eslint-disable @typescript-eslint/unbound-method */

describe("PayOnchain", () => {
    test("should copy amount reactively", async () => {
        const amount = 100_000;

        render(
            () => (
                <>
                    <TestComponent />
                    <PayOnchain
                        type={SwapType.Submarine}
                        assetSend={BTC}
                        assetReceive={BTC}
                        address={"btc1"}
                        bip21={"bitcoin:bc1"}
                        expectedAmount={amount}
                    />
                </>
            ),
            {
                wrapper: contextWrapper,
            },
        );
        globalSignals.setPairs(pairs);

        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-expect-error
        navigator.clipboard = {
            writeText: vi.fn(),
        } as unknown;

        const buttons = (await screen.findByTestId(
            "pay-onchain-buttons",
        )) as HTMLDivElement;
        expect(buttons).not.toBeUndefined();

        globalSignals.setSeparator(".");
        globalSignals.setDenomination(Denomination.Sat);
        fireEvent.click(buttons.children[0]);

        expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
            String(amount),
        );

        globalSignals.setDenomination(Denomination.Btc);
        fireEvent.click(buttons.children[0]);

        expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2);
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
            String(amount / 10 ** 8),
        );
    });

    // Review finding L1 (Dec 18)
    test.each([
        [BTC, "Pay this on the Bitcoin (BLAKE2b) chain only."],
        [SHA256, "Pay this on the Spamcoin (SHA-256) chain only."],
    ])("says which chain a %s payment belongs on", async (asset, line) => {
        render(
            () => (
                <>
                    <TestComponent />
                    <PayOnchain
                        type={SwapType.Chain}
                        assetSend={asset}
                        assetReceive={asset === BTC ? SHA256 : BTC}
                        address={"bc1qexample"}
                        bip21={"bitcoin:bc1qexample"}
                        expectedAmount={50_000}
                    />
                </>
            ),
            { wrapper: contextWrapper },
        );
        globalSignals.setPairs(pairs);

        const note = await screen.findByTestId("pay-chain-only");
        expect(note.textContent).toContain(line);
        expect(note.textContent).toContain("does not count for this swap");
    });
});
