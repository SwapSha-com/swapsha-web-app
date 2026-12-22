import { render, screen } from "@solidjs/testing-library";
import { SwapType } from "boltz-swaps/types";
import { createSignal } from "solid-js";

import { BTC, SHA256 } from "../../src/consts/Assets";
import i18n from "../../src/i18n/i18n";
import TransactionClaimed from "../../src/status/TransactionClaimed";
import type { SomeSwap } from "../../src/utils/swapCreator";
import { TestComponent, contextWrapper, payContext } from "../helper";

// A tester, Dec 22: "Congratulations" showed a quarter of an hour before
// the coins were in his wallet. It now waits for the claim's first
// confirmation; until then the page says the claim is sent.

const chainSwap = {
    id: "swap-1",
    type: SwapType.Chain,
    assetSend: SHA256,
    assetReceive: BTC,
    receiveAmount: 4_971_090,
    claimTx: "c".repeat(64),
} as unknown as SomeSwap;

describe("TransactionClaimed", () => {
    test("before the claim's first confirmation: claim sent, with its ID", () => {
        const [arrived] = createSignal(false);
        render(
            () => (
                <>
                    <TestComponent />
                    <TransactionClaimed arrived={arrived} />
                </>
            ),
            { wrapper: contextWrapper },
        );
        payContext.setSwap(chainSwap);

        expect(screen.getByTestId("claim-sent")).toBeInTheDocument();
        expect(screen.getByText(i18n.en.claim_sent)).toBeInTheDocument();
        expect(screen.getByText("c".repeat(64))).toBeInTheDocument();
        expect(screen.queryByText(i18n.en.congrats)).toBeNull();
    });

    test("once it has one: congratulations", () => {
        const [arrived, setArrived] = createSignal(false);
        render(
            () => (
                <>
                    <TestComponent />
                    <TransactionClaimed arrived={arrived} />
                </>
            ),
            { wrapper: contextWrapper },
        );
        payContext.setSwap(chainSwap);
        setArrived(true);

        expect(screen.getByText(i18n.en.congrats)).toBeInTheDocument();
        expect(screen.queryByTestId("claim-sent")).toBeNull();
    });

    test("without a watch (other swap kinds): congratulations as before", () => {
        render(
            () => (
                <>
                    <TestComponent />
                    <TransactionClaimed />
                </>
            ),
            { wrapper: contextWrapper },
        );
        payContext.setSwap(chainSwap);

        expect(screen.getByText(i18n.en.congrats)).toBeInTheDocument();
    });
});
