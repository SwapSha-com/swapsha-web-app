import { BigNumber } from "bignumber.js";
import { VsChevronDown } from "solid-icons/vs";
import { type Accessor, Show, createMemo, createSignal } from "solid-js";

import { getAssetLabel } from "../consts/Assets";
import { useCreateContext } from "../context/Create";
import { useGlobalContext } from "../context/Global";
import { feePercentText } from "../utils/calculate";
import { formatAmount, formatDenomination } from "../utils/denomination";
import type { MarketRateInfo } from "../utils/marketRate";
import AmountDenominator from "./AmountDenominator";
import { RoutingFee } from "./Fees";
import { MarketRateRows } from "./MarketRate";

// SwapSha: fees are shown in sats (or BTC), never converted to a fiat
// currency, so the page calls no price services (D36 item 7). Upstream's
// bridge, messaging and gas top-up fee lines are gone (D52).
//
// Dec 23 (a tester, Awoken Lazarus): the fees are taken from what the user
// receives, so they are in the receiving coin. They are shown with that
// coin's sign and unit word, and the total with its share of the amount;
// "89 181" under a Spamsuits switch read as three times the amount sent.
//
// Dec 23 (the operator): fees and rate sit in a drop-down under the Create
// Swap button, closed until the user opens it, one row for each line.
const FeesCollapse = (props: {
    rate: Accessor<MarketRateInfo | undefined>;
}) => {
    const { t, denomination, separator } = useGlobalContext();
    const { pair, receiveAmount, minerFee, sendAmount, boltzFee } =
        useCreateContext();

    const [open, setOpen] = createSignal(false);

    const boltzFeeAmount = createMemo(() => {
        if (!pair().isRoutable) {
            return BigNumber(0);
        }

        receiveAmount();
        return pair().feeOnSend(sendAmount());
    });

    const totalFee = createMemo(() =>
        BigNumber(minerFee()).plus(boltzFeeAmount()),
    );

    const feeAsset = () => pair().toAsset;
    const unit = () => formatDenomination(denomination(), feeAsset());
    const share = () => feePercentText(totalFee(), receiveAmount());
    // A fee for no amount reads as a charge: wait for an amount
    const hasAmount = () => BigNumber(receiveAmount()).gt(0);

    const Amount = (amountProps: { value: BigNumber; testid: string }) => (
        <span class="fee-amount">
            <span data-testid={amountProps.testid}>
                {formatAmount(
                    amountProps.value,
                    denomination(),
                    separator(),
                    feeAsset(),
                    true,
                )}
            </span>
            <AmountDenominator value={denomination()} asset={feeAsset()} />
            <span class="fee-unit">{unit()}</span>
        </span>
    );

    return (
        <section class="fees-rate" classList={{ "is-open": open() }}>
            <button
                type="button"
                class="fees-rate-toggle"
                data-testid="fees-toggle"
                aria-expanded={open()}
                aria-controls="fees-rate-body"
                onClick={() => setOpen(!open())}>
                <span class="fees-rate-title">{t("fees_and_rate")}</span>
                <span class="fees-rate-action">
                    {open() ? t("fees_and_rate_hide") : t("fees_and_rate_show")}
                    <span class="fees-toggle-icon">
                        <VsChevronDown />
                    </span>
                </span>
            </button>
            <div
                id="fees-rate-body"
                class="fees-details-shell"
                classList={{ "is-expanded": open() }}
                aria-hidden={!open()}
                inert={!open() || undefined}>
                <div class="fees-details-inner">
                    <div class="fees-rate-body" data-testid="fees-rate-body">
                        <Show
                            when={hasAmount()}
                            fallback={
                                <p
                                    class="fees-rate-note"
                                    data-testid="fees-need-amount">
                                    {t("fees_need_amount")}
                                </p>
                            }>
                            <div class="fees-row fees-row-main">
                                <span>{t("swap_fees")}</span>
                                <span class="fees-row-value">
                                    <Amount
                                        value={totalFee()}
                                        testid="fees-total-amount"
                                    />
                                    <Show when={share()}>
                                        {(text) => (
                                            <span
                                                class="fee-share"
                                                data-testid="fees-share">
                                                ({text()})
                                            </span>
                                        )}
                                    </Show>
                                </span>
                            </div>
                            <div class="fees-row fees-row-sub">
                                <span>{t("network_fee")}</span>
                                <span class="fees-row-value">
                                    <Amount
                                        value={BigNumber(minerFee())}
                                        testid="network-fee"
                                    />
                                </span>
                            </div>
                            <div class="fees-row fees-row-sub">
                                <span>
                                    {t("fee")} (
                                    {boltzFee()
                                        .toString()
                                        .replaceAll(".", separator())}
                                    %)
                                </span>
                                <span class="fees-row-value">
                                    <Amount
                                        value={boltzFeeAmount()}
                                        testid="boltz-fee"
                                    />
                                </span>
                            </div>
                            <p
                                class="fees-rate-note"
                                data-testid="fees-taken-from">
                                {t("fees_taken_from", {
                                    coin: getAssetLabel(feeAsset()),
                                })}
                            </p>
                        </Show>
                        <RoutingFee />
                        <Show when={props.rate()?.rate !== undefined}>
                            <hr class="fees-rate-rule" />
                        </Show>
                        <MarketRateRows info={props.rate} />
                    </div>
                </div>
            </div>
        </section>
    );
};

export default FeesCollapse;
