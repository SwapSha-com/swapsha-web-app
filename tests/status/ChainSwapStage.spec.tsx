import { render, screen } from "@solidjs/testing-library";
import { SwapType } from "boltz-swaps/types";
import { createSignal } from "solid-js";

import { BTC, SHA256 } from "../../src/consts/Assets";
import { swapStatusPending } from "../../src/consts/SwapStatus";
import type * as PayContextModule from "../../src/context/Pay";
import i18n from "../../src/i18n/i18n";
import TransactionConfirmed from "../../src/status/TransactionConfirmed";
import TransactionMempool from "../../src/status/TransactionMempool";
import type { SomeSwap } from "../../src/utils/swapCreator";
import { contextWrapper } from "../helper";

// A tester, Dec 21: "Transaction is in mempool" showed for his payment and
// for SwapSha's lockup alike, so the page looked stuck after his payment had
// confirmed. A chain swap is shown by its stage, with the confirmations of
// SwapSha's lockup as they come in.

type Wait = { message: string; confirmations?: number; needed?: number };

const payContextMock = vi.hoisted(
    (): {
        isSwapClaiming: (id: string) => boolean;
        claimWait: (id: string) => Wait | undefined;
        statusTx: { id?: string };
    } => ({
        isSwapClaiming: () => false,
        claimWait: () => undefined,
        statusTx: {},
    }),
);

vi.mock("../../src/context/Pay", async () => {
    const actual = await vi.importActual<typeof PayContextModule>(
        "../../src/context/Pay",
    );
    return {
        ...actual,
        usePayContext: () => ({
            isSwapClaiming: (id: string) => payContextMock.isSwapClaiming(id),
            swapStatusTransaction: () => payContextMock.statusTx,
            claimWait: (id: string) => payContextMock.claimWait(id),
        }),
    };
});

const chainSwap = (assetSend: string, assetReceive: string) => {
    const [swap] = createSignal<SomeSwap | null>({
        id: "swap-1",
        type: SwapType.Chain,
        assetSend,
        assetReceive,
    } as SomeSwap);
    return swap;
};

const stageText = () => screen.getByTestId("chain-swap-stage").textContent;
const step = () => screen.getByTestId("chain-step").textContent;

describe("a chain swap, stage by stage", () => {
    beforeEach(() => {
        payContextMock.isSwapClaiming = () => false;
        payContextMock.claimWait = () => undefined;
        payContextMock.statusTx = {};
    });

    test("step 1: the user's payment is in the mempool", () => {
        render(
            () => (
                <TransactionMempool
                    swap={chainSwap(SHA256, BTC)}
                    status={swapStatusPending.TransactionMempool}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(step()).toEqual("Step 4 of 8 \u00b7 Nothing to do");
        expect(stageText()).toContain("Your payment is in the mempool");
        expect(stageText()).toContain(
            "Waiting for it to confirm on the Spamcoin (SHA-256) chain.",
        );
        expect(stageText()).toContain(i18n.en.tx_in_mempool_warning);
        expect(screen.queryByText(i18n.en.tx_in_mempool)).toBeNull();
    });

    test("step 2: the payment is confirmed and SwapSha is checking it, not claiming", () => {
        render(
            () => (
                <TransactionConfirmed
                    swap={chainSwap(SHA256, BTC)}
                    status={swapStatusPending.TransactionConfirmed}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(step()).toEqual("Step 5 of 8 \u00b7 Nothing to do");
        expect(stageText()).toContain("Your payment is confirmed");
        expect(stageText()).toContain("SwapSha is checking it");
        // Two confirmations of a payment in Spamcoin too (Dec 22, finding H)
        expect(stageText()).toContain(
            "It also waits until your payment has 2 confirmations.",
        );
        expect(screen.queryByText(i18n.en.tx_ready_to_claim)).toBeNull();
        expect(screen.queryByText(i18n.en.tx_confirmed)).toBeNull();
    });

    test("step 2, paid on the BLAKE2b chain: SwapSha waits for the second confirmation too", () => {
        render(
            () => (
                <TransactionConfirmed
                    swap={chainSwap(BTC, SHA256)}
                    status={swapStatusPending.TransactionConfirmed}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(stageText()).toContain(
            "It also waits until your payment has 2 confirmations.",
        );
    });

    test("step 3: SwapSha has locked, and the page says what it waits for", () => {
        render(
            () => (
                <TransactionMempool
                    swap={chainSwap(SHA256, BTC)}
                    status={swapStatusPending.TransactionServerMempool}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(step()).toEqual("Step 6 of 8 \u00b7 Nothing to do");
        expect(stageText()).toContain("SwapSha has locked its coins");
        expect(stageText()).toContain(
            "once SwapSha's lockup has 2 confirmations on the Bitcoin (BLAKE2b) chain",
        );
        expect(screen.queryByText(i18n.en.tx_in_mempool)).toBeNull();
        // Nothing counted yet
        expect(screen.queryByTestId("chain-progress")).toBeNull();
    });

    test("step 3, one block later: the confirmations are counted", () => {
        payContextMock.claimWait = (id) =>
            id === "swap-1"
                ? { message: "1 of 2", confirmations: 1, needed: 2 }
                : undefined;
        render(
            () => (
                <TransactionConfirmed
                    swap={chainSwap(SHA256, BTC)}
                    status={swapStatusPending.TransactionServerConfirmed}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(step()).toEqual("Step 6 of 8 \u00b7 Nothing to do");
        expect(screen.getByTestId("chain-progress").textContent).toEqual(
            "Confirmations so far: 1 of 2",
        );
        expect(screen.queryByTestId("chain-wait")).toBeNull();
        expect(screen.queryByText(i18n.en.tx_ready_to_claim)).toBeNull();
    });

    test("a wait that is not about confirmations is shown in its own words", () => {
        const notInSync = "Your Bitcoin (BLAKE2b) node is not in sync.";
        payContextMock.claimWait = () => ({ message: notInSync });
        render(
            () => (
                <TransactionConfirmed
                    swap={chainSwap(SHA256, BTC)}
                    status={swapStatusPending.TransactionServerConfirmed}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(screen.getByTestId("chain-wait").textContent).toEqual(notInSync);
        expect(screen.queryByTestId("chain-progress")).toBeNull();
    });

    test("the payment's ID is shown with a copy button, and kept once SwapSha has locked", () => {
        const txid = "ab".repeat(32);
        payContextMock.statusTx = { id: txid };
        const swap = chainSwap(SHA256, BTC);
        const [status, setStatus] = createSignal<string>(
            swapStatusPending.TransactionMempool,
        );
        render(() => <TransactionMempool swap={swap} status={status()} />, {
            wrapper: contextWrapper,
        });

        expect(screen.getByTestId("tx-id").textContent).toContain(txid);
        expect(screen.getByTestId("tx-id").textContent).toContain(
            "mempool.space",
        );

        // the status now names SwapSha's lockup: the payment's ID stays
        payContextMock.statusTx = { id: "cd".repeat(32) };
        setStatus(swapStatusPending.TransactionServerMempool);
        expect(screen.getByTestId("tx-id").textContent).toContain(txid);
    });

    test("step 4: while the page claims, it says so", () => {
        payContextMock.isSwapClaiming = (id) => id === "swap-1";
        render(
            () => (
                <TransactionConfirmed
                    swap={chainSwap(SHA256, BTC)}
                    status={swapStatusPending.TransactionServerConfirmed}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(step()).toEqual("Step 7 of 8 \u00b7 Nothing to do");
        expect(
            screen.getByText(i18n.en.broadcasting_claim),
        ).toBeInTheDocument();
        expect(screen.queryByTestId("chain-swap-stage")).toBeNull();
    });

    test("received on the SHA-256 chain: one block is what the page waits for", () => {
        render(
            () => (
                <TransactionMempool
                    swap={chainSwap(BTC, SHA256)}
                    status={swapStatusPending.TransactionServerMempool}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(stageText()).toContain(
            "once SwapSha's lockup is in a block on the Spamcoin (SHA-256) chain",
        );
    });

    test("a swap of another kind keeps the words it had", () => {
        const [reverse] = createSignal<SomeSwap | null>({
            id: "swap-2",
            type: SwapType.Reverse,
            assetReceive: BTC,
        } as SomeSwap);
        render(
            () => (
                <TransactionConfirmed
                    swap={reverse}
                    status={swapStatusPending.TransactionConfirmed}
                />
            ),
            { wrapper: contextWrapper },
        );

        expect(screen.getByText(i18n.en.tx_confirmed)).toBeInTheDocument();
        expect(screen.queryByTestId("chain-swap-stage")).toBeNull();
    });

    test("without a swap, the old view still renders", () => {
        render(() => <TransactionConfirmed />, { wrapper: contextWrapper });
        expect(screen.getByText(i18n.en.tx_confirmed)).toBeInTheDocument();
    });
});
