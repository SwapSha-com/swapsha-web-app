import { fireEvent, render, screen } from "@solidjs/testing-library";

import Denomination from "../../src/components/settings/Denomination";
import { BTC, LN, SHA256 } from "../../src/consts/Assets";
import Pair from "../../src/utils/Pair";
import {
    TestComponent,
    contextWrapper,
    globalSignals,
    signals,
} from "../helper";

describe("Denomination", () => {
    test("should change denomination on button click", async () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <Denomination />
                </>
            ),
            {
                wrapper: contextWrapper,
            },
        );

        const btcDenomination = (await screen.findByTestId(
            "btc-denomination-button",
        )) as HTMLDivElement;
        const satsDenomination = (await screen.findByTestId(
            "sats-denomination-button",
        )) as HTMLDivElement;

        expect(btcDenomination.classList.contains("active")).toBeFalsy();
        expect(satsDenomination.classList.contains("active")).toBeTruthy();
        expect(globalSignals.denomination()).toEqual("sat");

        fireEvent.click(btcDenomination);

        expect(btcDenomination.classList.contains("active")).toBeTruthy();
        expect(satsDenomination.classList.contains("active")).toBeFalsy();
        expect(globalSignals.denomination()).toEqual("btc");
    });

    // SwapSha D64: the whole-coin side names the coin sent
    describe("the whole-coin label follows the coin sent", () => {
        const renderSwitch = () =>
            render(
                () => (
                    <>
                        <TestComponent />
                        <Denomination />
                    </>
                ),
                {
                    wrapper: contextWrapper,
                },
            );
        const send = (fromAsset: string, toAsset: string) =>
            signals.setPair(
                new Pair(globalSignals.pairs(), fromAsset, toAsset),
            );

        // Dec 22 (the operator): the orange sign with SPM, as in the Send row
        test("SPM with the orange sign when sending Spamcoin", async () => {
            renderSwitch();
            send(SHA256, BTC);

            const button = await screen.findByTestId("btc-denomination-button");
            expect(button.textContent).toEqual("SPM");
            expect(
                button.querySelector('[data-denominator="btc"]'),
            ).toHaveAttribute("data-coin", SHA256);
        });

        test("BTC when sending Bitcoin (BLAKE2b), with its glyph", async () => {
            renderSwitch();
            send(BTC, SHA256);

            const button = await screen.findByTestId("btc-denomination-button");
            expect(button.textContent).toEqual("BTC");
            // in the gold of the Bitcoin (BLAKE2b) coin icon
            expect(
                button.querySelector('[data-denominator="btc"]'),
            ).toHaveAttribute("data-coin", BTC);
            expect(
                (
                    await screen.findByTestId("sats-denomination-button")
                ).querySelector('[data-denominator="sat"]'),
            ).toHaveAttribute("data-coin", BTC);
        });

        test("BTC when sending over Lightning", async () => {
            renderSwitch();
            send(LN, BTC);

            const button = await screen.findByTestId("btc-denomination-button");
            expect(button.textContent).toEqual("BTC");
        });

        test("the small unit is Spamsuits for Spamcoin, sats for Bitcoin", async () => {
            renderSwitch();
            send(SHA256, BTC);
            const small = await screen.findByTestId("sats-denomination-button");
            expect(small.textContent).toEqual("Spamsuits");
            expect(
                small.querySelector('[data-denominator="sat"]'),
            ).toHaveAttribute("data-coin", SHA256);

            send(BTC, SHA256);
            expect(small.textContent).toEqual("sats");
        });
    });
});
