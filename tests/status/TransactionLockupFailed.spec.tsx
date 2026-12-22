import { render, screen } from "@solidjs/testing-library";
import { OutputType } from "boltz-core";
import { SwapType } from "boltz-swaps/types";
import { createSignal } from "solid-js";

import { BTC } from "../../src/consts/Assets";
import { swapStatusFailed } from "../../src/consts/SwapStatus";
import i18n from "../../src/i18n/i18n";
import TransactionLockupFailed from "../../src/status/TransactionLockupFailed";
import type { SomeSwap } from "../../src/utils/swapCreator";
import { TestComponent, contextWrapper, payContext } from "../helper";

describe("TransactionLockupFailed", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test("should show refund button for Taproot swaps", async () => {
        // eslint-disable-next-line solid/reactivity
        const [, setStatusOverride] = createSignal<string>();

        render(
            () => (
                <>
                    <TestComponent />
                    <TransactionLockupFailed
                        setStatusOverride={setStatusOverride}
                    />
                </>
            ),
            {
                wrapper: contextWrapper,
            },
        );
        payContext.setSwap({
            assetReceive: BTC,
            version: OutputType.Taproot,
            type: SwapType.Chain,
        } as SomeSwap);
        payContext.setRefundableUTXOs([{ hex: "0x0" }]);

        await expect(
            screen.findByText(i18n.en.refund),
        ).resolves.not.toBeUndefined();
    });

    test.each(Object.values(swapStatusFailed))(
        "should show refund button for failed swap with any UTXO",
        async (status) => {
            // eslint-disable-next-line solid/reactivity
            const [, setStatusOverride] = createSignal<string>();

            render(
                () => (
                    <>
                        <TestComponent />
                        <TransactionLockupFailed
                            setStatusOverride={setStatusOverride}
                        />
                    </>
                ),
                {
                    wrapper: contextWrapper,
                },
            );
            payContext.setRefundableUTXOs([
                {
                    hex: "0x",
                    timeoutEta: undefined,
                    timeoutBlockHeight: undefined,
                },
            ]);
            payContext.setSwap({
                assetReceive: BTC,
                version: OutputType.Taproot,
                status: status,
                type: SwapType.Chain,
            } as SomeSwap);

            await expect(
                screen.findByText(i18n.en.refund),
            ).resolves.not.toBeUndefined();
        },
    );

    test("should not show refund button for swap with no UTXO", async () => {
        // eslint-disable-next-line solid/reactivity
        const [, setStatusOverride] = createSignal<string>();

        render(
            () => (
                <>
                    <TestComponent />
                    <TransactionLockupFailed
                        setStatusOverride={setStatusOverride}
                    />
                </>
            ),
            {
                wrapper: contextWrapper,
            },
        );
        payContext.setSwap({
            assetReceive: BTC,
            version: OutputType.Taproot,
            status: swapStatusFailed.SwapExpired,
            type: SwapType.Chain,
        } as SomeSwap);

        await expect(
            screen.findByText(i18n.en.no_lockup_transaction),
        ).resolves.not.toBeUndefined();
    });

    test("should not show refund button for reverse swaps", () => {
        // eslint-disable-next-line solid/reactivity
        const [, setStatusOverride] = createSignal<string>();

        render(
            () => (
                <>
                    <TestComponent />
                    <TransactionLockupFailed
                        setStatusOverride={setStatusOverride}
                    />
                </>
            ),
            {
                wrapper: contextWrapper,
            },
        );
        payContext.setSwap({
            assetReceive: BTC,
            version: OutputType.Taproot,
            status: swapStatusFailed.SwapExpired,
            type: SwapType.Reverse,
        } as SomeSwap);

        expect(screen.queryByText(i18n.en.no_lockup_transaction)).toBeNull();
        expect(screen.queryByTestId("refundAddress")).toBeNull();
    });

    // SwapSha B3 (D66): the real reason, in plain words and in the provider's
    describe("failure reason", () => {
        const renderFailed = (reason: string) => {
            // eslint-disable-next-line solid/reactivity
            const [, setStatusOverride] = createSignal<string>();
            render(
                () => (
                    <>
                        <TestComponent />
                        <TransactionLockupFailed
                            setStatusOverride={setStatusOverride}
                        />
                    </>
                ),
                {
                    wrapper: contextWrapper,
                },
            );
            payContext.setFailureReason(reason);
            payContext.setSwap({
                assetReceive: BTC,
                version: OutputType.Taproot,
                status: swapStatusFailed.TransactionLockupFailed,
                type: SwapType.Chain,
            } as SomeSwap);
        };

        test("explains a replay refusal and still shows the provider's text", async () => {
            const reason =
                "REPLAY_FLAGGED: user lockup abc: SHA256: history too long to check here (D63 limit: 200 transactions)";
            renderFailed(reason);

            expect(
                (await screen.findByTestId("failure-explanation")).textContent,
            ).toEqual(i18n.en.failure_replay);
            expect(
                (await screen.findByTestId("failure-reason")).textContent,
            ).toContain(
                // the provider's text, with the chains named as on the page
                "REPLAY_FLAGGED: user lockup abc: Spamcoin (SHA-256): history too long to check here (D63 limit: 200 transactions)",
            );
        });

        test("explains a refusal after a restart", async () => {
            renderFailed(
                "RESTARTED: SwapSha restarted after this payment confirmed and before it locked.",
            );

            expect(
                (await screen.findByTestId("failure-explanation")).textContent,
            ).toEqual(i18n.en.failure_restarted);
        });

        test("a reason without a code is shown as it is", async () => {
            renderFailed("locked 47000 is less than expected 52000");

            expect(
                (await screen.findByTestId("failure-reason")).textContent,
            ).toContain("locked 47000 is less than expected 52000");
            expect(screen.queryByTestId("failure-explanation")).toBeNull();
        });
    });
});
