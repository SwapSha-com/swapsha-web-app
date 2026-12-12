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

        test("SPM when sending Spamcoin, with no Bitcoin glyph", async () => {
            renderSwitch();
            send(SHA256, BTC);

            const button = await screen.findByTestId("btc-denomination-button");
            expect(button.textContent).toEqual("SPM");
            expect(button.querySelector('[data-denominator="btc"]')).toBeNull();
            expect(
                (await screen.findByTestId("whole-coin-ticker")).textContent,
            ).toEqual("SPM");
        });

        test("BTC when sending Bitcoin (BLAKE2b), with its glyph", async () => {
            renderSwitch();
            send(BTC, SHA256);

            const button = await screen.findByTestId("btc-denomination-button");
            expect(button.textContent).toEqual("BTC");
            expect(
                button.querySelector('[data-denominator="btc"]'),
            ).not.toBeNull();
            expect(screen.queryByTestId("whole-coin-ticker")).toBeNull();
        });

        test("BTC when sending over Lightning", async () => {
            renderSwitch();
            send(LN, BTC);

            const button = await screen.findByTestId("btc-denomination-button");
            expect(button.textContent).toEqual("BTC");
        });

        test("the sats side never changes", async () => {
            renderSwitch();
            send(SHA256, BTC);

            expect(
                (await screen.findByTestId("sats-denomination-button"))
                    .textContent,
            ).toEqual("sats");
        });
    });
});
