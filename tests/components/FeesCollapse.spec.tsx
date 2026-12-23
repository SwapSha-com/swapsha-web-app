import { fireEvent, render, screen } from "@solidjs/testing-library";
import { BigNumber } from "bignumber.js";

import FeesCollapse from "../../src/components/FeesCollapse";
import { BTC, SHA256 } from "../../src/consts/Assets";
import Pair from "../../src/utils/Pair";
import type { MarketRateInfo } from "../../src/utils/marketRate";
import {
    TestComponent,
    contextWrapper,
    globalSignals,
    signals,
} from "../helper";

// Dec 23 (the operator): fees and rate in a drop-down under the button,
// closed until the user opens it
const rate: MarketRateInfo = {
    mode: "market",
    state: "fresh",
    rate: 0.00495384,
    source: "xbt.live",
    newSwaps: true,
};

const renderFees = (info: MarketRateInfo | undefined = rate) =>
    render(
        () => (
            <>
                <TestComponent />
                <FeesCollapse rate={() => info} />
            </>
        ),
        { wrapper: contextWrapper },
    );

const sendSpamcoin = () =>
    signals.setPair(new Pair(globalSignals.pairs(), SHA256, BTC));

describe("FeesCollapse", () => {
    test("is closed until the user opens it", async () => {
        renderFees();
        sendSpamcoin();

        const toggle = await screen.findByTestId("fees-toggle");
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        const shell = document.getElementById("fees-rate-body");
        expect(shell).toHaveAttribute("aria-hidden", "true");
        expect(shell?.hasAttribute("inert")).toBe(true);

        fireEvent.click(toggle);

        expect(toggle).toHaveAttribute("aria-expanded", "true");
        expect(shell).toHaveAttribute("aria-hidden", "false");
        expect(shell?.hasAttribute("inert")).toBe(false);

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-expanded", "false");
    });

    test("waits for an amount before showing fees", async () => {
        renderFees();
        sendSpamcoin();
        signals.setMinerFee(416);

        expect(await screen.findByTestId("fees-need-amount")).not.toBeNull();
        expect(screen.queryByTestId("network-fee")).toBeNull();
        // The rate needs no amount
        expect(screen.getByTestId("market-rate-line")).not.toBeNull();
    });

    test("shows the fees in the coin received, with their share", async () => {
        renderFees();
        sendSpamcoin();
        signals.setMinerFee(734);
        signals.setSendAmount(BigNumber(100_000));
        signals.setReceiveAmount(BigNumber(19_832_372));

        expect(await screen.findByTestId("network-fee")).not.toBeNull();
        expect(screen.queryByTestId("fees-need-amount")).toBeNull();
        expect(screen.getByTestId("fees-share").textContent).toMatch(
            /^\(\d+\.\d%\)$/,
        );
        expect(screen.getByTestId("fees-taken-from").textContent).toContain(
            "Bitcoin (BLAKE2b)",
        );
    });

    test("leaves the rate out when the provider gives none", async () => {
        renderFees(undefined);
        sendSpamcoin();

        await screen.findByTestId("fees-toggle");
        expect(screen.queryByTestId("market-rate")).toBeNull();
    });
});
