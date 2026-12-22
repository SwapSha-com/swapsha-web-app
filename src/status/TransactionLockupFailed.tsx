import type { Transaction as BtcTransaction } from "@scure/btc-signer";
import BigNumber from "bignumber.js";
import {
    acceptChainSwapNewQuote,
    getChainSwapNewQuote,
    getChainSwapTransactions,
} from "boltz-swaps/client";
import { SwapType } from "boltz-swaps/types";
import { getOutputAmount, getTransaction } from "boltz-swaps/utxo";
import log from "loglevel";
import { ImArrowDown } from "solid-icons/im";
import {
    type Accessor,
    type Setter,
    Show,
    createEffect,
    createResource,
    createSignal,
    onCleanup,
} from "solid-js";

import LoadingSpinner from "../components/LoadingSpinner";
import RefundButton from "../components/RefundButton";
import { useGlobalContext } from "../context/Global";
import { usePayContext } from "../context/Pay";
import { useModifySwap } from "../hooks/useModifySwap";
import type { DictKey } from "../i18n/i18n";
import NotFound from "../pages/NotFound";
import { withChainSwapQuoteLock } from "../utils/chainSwapQuote";
import { decodeAddress, findOutputByScript } from "../utils/compat";
import { formatAmount, formatSwapAmountForLog } from "../utils/denomination";
import { formatError } from "../utils/errors";
import { explainFailure, readableReason } from "../utils/failureReason";
import { isRefundableSwapType } from "../utils/rescue";
import type { ChainSwap, SubmarineSwap } from "../utils/swapCreator";
import SwapRefunded from "./SwapRefunded";

type ReplacementQuote = {
    sentAmount: number;
    quote: number;
    receiveAmount: number;
};

const applyReplacementQuote = (
    swap: ChainSwap,
    quoteData: ReplacementQuote,
) => {
    swap.receiveAmount = quoteData.receiveAmount;
    swap.claimDetails.amount = quoteData.quote;
};

const Amount = (props: { label: DictKey; amount: number; asset: string }) => {
    const { t, denomination, separator } = useGlobalContext();

    return (
        <div>
            <div>{t(props.label)}</div>
            <span>
                {`${
                    formatAmount(
                        new BigNumber(props.amount),
                        denomination(),
                        separator(),
                        props.asset,
                    ) || 0
                }`}
                <span class="denominator" data-denominator={denomination()} />
            </span>
        </div>
    );
};

const TransactionLockupFailed = (props: {
    setStatusOverride: Setter<string | undefined>;
}) => {
    const { t, fetchPairs, pairs } = useGlobalContext();
    const { failureReason, swap } = usePayContext();
    // SwapSha B3 (D66): why a new quote could not be had. Kept apart from
    // the swap's own failure reason, which upstream replaced with it.
    const [quoteError, setQuoteError] = createSignal<string>("");
    const modifySwap = useModifySwap();
    const [loading, setLoading] = createSignal(false);

    const [newQuote, newQuoteActions] = createResource<
        ReplacementQuote | undefined
    >(async () => {
        if (swap() === null || swap()!.type !== SwapType.Chain) {
            return undefined;
        }

        const chainSwap = swap() as ChainSwap;

        try {
            log.info(
                `Fetching replacement quote for chain swap ${chainSwap.id}`,
                {
                    assetSend: chainSwap.assetSend,
                    assetReceive: chainSwap.assetReceive,
                },
            );
            const [quote, transactions] = await Promise.all([
                getChainSwapNewQuote(chainSwap.id),
                getChainSwapTransactions(chainSwap.id),
                fetchPairs(),
            ]);

            const currentPairs = pairs();
            if (currentPairs === undefined) {
                throw new Error("pairs are unavailable");
            }
            const claimFee =
                currentPairs[SwapType.Chain][chainSwap.assetSend][
                    chainSwap.assetReceive
                ].fees.minerFees.user.claim + 1;

            const lockupTxHex = transactions.userLock.transaction.hex;
            let sentAmountSource = "swap.sendAmount";
            let outputAmount = chainSwap.sendAmount;

            if (lockupTxHex !== undefined) {
                sentAmountSource = "userLock.transaction.hex";
                const lockTransaction = getTransaction().fromHex(lockupTxHex);
                const { script: lockupScript } = decodeAddress(
                    chainSwap.assetSend,
                    chainSwap.lockupDetails.lockupAddress,
                );

                const output = findOutputByScript(
                    lockTransaction as BtcTransaction,
                    lockupScript,
                );
                outputAmount = await getOutputAmount(output as never);
            }
            const receiveAmount = BigNumber(quote.amount - claimFee);

            log.info(
                `Prepared replacement quote for chain swap ${chainSwap.id}`,
                {
                    rawQuoteAmount: formatSwapAmountForLog(quote.amount),
                    claimFee: formatSwapAmountForLog(claimFee),
                    receiveAmount: formatSwapAmountForLog(receiveAmount),
                    sentAmount: formatSwapAmountForLog(outputAmount),
                    sentAmountSource,
                },
            );

            props.setStatusOverride("quote.available");
            return {
                quote: quote.amount,
                sentAmount: outputAmount,
                receiveAmount: receiveAmount.toNumber(),
            };
        } catch (e) {
            log.warn(
                `Getting new quote for swap ${swap()?.id} failed: ${formatError(e)}`,
            );

            setQuoteError(formatError(e));
        }

        return undefined;
    });

    const [quoteRejected, setQuoteRejected] = createSignal<boolean>(false);

    const acceptQuote = async (
        currentSwap: ChainSwap,
        quoteData: ReplacementQuote,
    ) => {
        log.info(
            `Accepting replacement quote for chain swap ${currentSwap.id}`,
            {
                backendQuoteAmount: formatSwapAmountForLog(quoteData.quote),
                receiveAmount: formatSwapAmountForLog(quoteData.receiveAmount),
            },
        );
        setLoading(true);
        try {
            await withChainSwapQuoteLock(currentSwap.id, async () => {
                await modifySwap<ChainSwap>(currentSwap.id, (swap) =>
                    applyReplacementQuote(swap, quoteData),
                );
                await acceptChainSwapNewQuote(currentSwap.id, quoteData.quote);
            });
            log.info(
                `Accepted replacement quote for chain swap ${currentSwap.id}`,
            );
        } catch (e) {
            log.warn(`Accepting new quote failed: ${formatError(e)}`);
            await newQuoteActions.refetch();
        } finally {
            setLoading(false);
        }
    };

    createEffect(() => {
        if (quoteRejected()) {
            props.setStatusOverride(undefined);
        }
    });

    onCleanup(() => {
        props.setStatusOverride(undefined);
    });

    return (
        <Show when={swap() !== null} fallback={<NotFound />}>
            <Show
                when={newQuote.state === "ready"}
                fallback={<LoadingSpinner />}>
                <Show
                    when={newQuote() !== undefined && !quoteRejected()}
                    fallback={
                        <>
                            <Show when={swap()?.refundTx === undefined}>
                                <h2>{t("lockup_failed")}</h2>
                                <Show when={explainFailure(failureReason())}>
                                    {(explanation) => (
                                        <p data-testid="failure-explanation">
                                            {t(explanation())}
                                        </p>
                                    )}
                                </Show>
                                <p data-testid="failure-reason">
                                    {t("failure_reason")}:{" "}
                                    {readableReason(
                                        failureReason() || quoteError(),
                                    )}
                                </p>
                                <Show
                                    when={
                                        failureReason() !== "" &&
                                        quoteError() !== "" &&
                                        quoteError() !== failureReason()
                                    }>
                                    <p data-testid="quote-error">
                                        {t("failure_no_new_quote")}:{" "}
                                        {quoteError()}
                                    </p>
                                </Show>
                                <hr />
                                <Show when={isRefundableSwapType(swap())}>
                                    <RefundButton
                                        swap={
                                            swap as Accessor<
                                                SubmarineSwap | ChainSwap
                                            >
                                        }
                                    />
                                </Show>
                            </Show>
                            <Show when={swap()?.refundTx !== undefined}>
                                <SwapRefunded refundTxId={swap()!.refundTx!} />
                            </Show>
                        </>
                    }>
                    <div class="quote">
                        <Amount
                            label={"sent"}
                            amount={newQuote()!.sentAmount}
                            asset={swap()!.assetSend}
                        />
                        <ImArrowDown size={15} style={{ opacity: 0.5 }} />
                        <Amount
                            label={"will_receive"}
                            amount={newQuote()!.receiveAmount}
                            asset={swap()!.assetReceive}
                        />
                    </div>

                    <div class="btns btns-space-between">
                        <button
                            class="btn btn-success"
                            onClick={async () => {
                                const currentSwap = swap() as ChainSwap;
                                const quoteData = newQuote();
                                if (quoteData === undefined) {
                                    return;
                                }

                                log.info(
                                    `Accepting new quote for swap ${currentSwap.id}`,
                                    quoteData,
                                );
                                await acceptQuote(currentSwap, quoteData);
                            }}
                            disabled={loading()}>
                            {loading() ? (
                                <LoadingSpinner class="inner-spinner" />
                            ) : (
                                t("accept")
                            )}
                        </button>
                        <button
                            class="btn btn-danger"
                            onClick={() => setQuoteRejected(true)}
                            disabled={loading()}>
                            {t("refund")}
                        </button>
                    </div>
                </Show>
            </Show>
        </Show>
    );
};

export default TransactionLockupFailed;
