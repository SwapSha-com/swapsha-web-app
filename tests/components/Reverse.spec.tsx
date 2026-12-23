import { fireEvent, render } from "@solidjs/testing-library";
import { BigNumber } from "bignumber.js";

import Reverse from "../../src/components/Reverse";
import { BTC, LN, SHA256 } from "../../src/consts/Assets";
import { Side } from "../../src/consts/Enums";
import Pair from "../../src/utils/Pair";
import { TestComponent, contextWrapper, signals } from "../helper";

const setPairAssets = (fromAsset: string, toAsset: string) => {
    signals.setPair(new Pair(signals.pair().pairs, fromAsset, toAsset));
};

describe("Reverse", () => {
    test("should reverse assets", () => {
        const {
            container: { firstChild: flip },
        } = render(
            () => (
                <>
                    <Reverse />
                    <TestComponent />
                </>
            ),
            {
                wrapper: contextWrapper,
            },
        );

        setPairAssets(BTC, LN);

        fireEvent.click(flip!);

        expect(signals.pair().fromAsset).toEqual(LN);
        expect(signals.pair().toAsset).toEqual(BTC);
    });

    test("should clear onChainAddress on reverse", () => {
        const {
            container: { firstChild: flip },
        } = render(
            () => (
                <>
                    <Reverse />
                    <TestComponent />
                </>
            ),
            {
                wrapper: contextWrapper,
            },
        );

        signals.setOnchainAddress("2N17VNGbi4yUHtkD7vhrc8cpi9JGVmC8scn");
        setPairAssets(SHA256, BTC);

        fireEvent.click(flip!);

        expect(signals.onchainAddress()).toEqual("");
    });

    test("should clear invoice on reverse", () => {
        const {
            container: { firstChild: flip },
        } = render(
            () => (
                <>
                    <Reverse />
                    <TestComponent />
                </>
            ),
            { wrapper: contextWrapper },
        );

        signals.setInvoice("lnbc1invoice");
        setPairAssets(BTC, LN);

        fireEvent.click(flip!);

        expect(signals.invoice()).toEqual("");
    });

    test("should preserve invoice on reverse when destination is locked", () => {
        const {
            container: { firstChild: flip },
        } = render(
            () => (
                <>
                    <Reverse />
                    <TestComponent />
                </>
            ),
            { wrapper: contextWrapper },
        );

        const lockedInvoice = "lnbc1lockedinvoice";
        signals.setInvoice(lockedInvoice);
        signals.setDestinationLocked(true);
        setPairAssets(BTC, LN);

        fireEvent.click(flip!);

        expect(signals.invoice()).toEqual(lockedInvoice);
    });

    // Dec 23 (a tester): the amounts change places with the coins
    test("what was to be received becomes what is sent", () => {
        const {
            container: { firstChild: flip },
        } = render(
            () => (
                <>
                    <Reverse />
                    <TestComponent />
                </>
            ),
            { wrapper: contextWrapper },
        );

        setPairAssets(SHA256, BTC);
        signals.setSendAmount(BigNumber(25_000));
        signals.setReceiveAmount(BigNumber(4_965_123));

        fireEvent.click(flip!);

        expect(signals.pair().fromAsset).toEqual(BTC);
        expect(signals.sendAmount().toNumber()).toEqual(4_965_123);
        expect(signals.amountChanged()).toEqual(Side.Send);
    });
});
