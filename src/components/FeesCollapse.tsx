import { BigNumber } from "bignumber.js";
import { VsChevronRight } from "solid-icons/vs";
import { Show, createMemo, createSignal } from "solid-js";

import { useCreateContext } from "../context/Create";
import { useGlobalContext } from "../context/Global";
import { feePercentText } from "../utils/calculate";
import { formatAmount, formatDenomination } from "../utils/denomination";
import AmountDenominator from "./AmountDenominator";
import { RoutingFee } from "./Fees";

// SwapSha: fees are shown in sats (or BTC), never converted to a fiat
// currency, so the page calls no price services (D36 item 7). Upstream's
// bridge, messaging and gas top-up fee lines are gone (D52).
//
// Dec 23 (a tester, Awoken Lazarus): the fees are taken from what the user
// receives, so they are in the receiving coin. They are shown with that
// coin's sign and unit word, and the total with its share of the amount;
// "89 181" under a Spamsuits switch read as three times the amount sent.
const FeesCollapse = () => {
    const { t, denomination, separator } = useGlobalContext();
    const { pair, receiveAmount, minerFee, sendAmount, boltzFee } =
        useCreateContext();

    const [feesExpanded, setFeesExpanded] = createSignal(false);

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

    return (
        <>
            <button
                type="button"
                class="fees-toggle"
                data-testid="fees-toggle"
                aria-expanded={feesExpanded()}
                onClick={() => setFeesExpanded(!feesExpanded())}>
                <span class="fees-toggle-label">
                    <span class="fees-toggle-icon">
                        <VsChevronRight />
                    </span>
                    {t("swap_fees")}:
                </span>
                <span class="fees-toggle-value">
                    <span data-testid="fees-total-amount">
                        {formatAmount(
                            totalFee(),
                            denomination(),
                            separator(),
                            feeAsset(),
                            true,
                        )}
                    </span>
                    <AmountDenominator
                        value={denomination()}
                        asset={feeAsset()}
                    />
                    <span class="fee-unit" data-testid="fees-total-unit">
                        {unit()}
                    </span>
                    <Show when={share()}>
                        {(text) => (
                            <span class="fee-share" data-testid="fees-share">
                                ({text()})
                            </span>
                        )}
                    </Show>
                </span>
            </button>
            <div
                class="fees-details-shell"
                classList={{ "is-expanded": feesExpanded() }}
                aria-hidden={!feesExpanded()}
                inert={!feesExpanded() || undefined}>
                <div class="fees-details-inner">
                    <label class="fees-details">
                        {t("network_fee")}:{" "}
                        <span class="fee-amount">
                            <span class="network-fee" data-testid="network-fee">
                                {formatAmount(
                                    BigNumber(minerFee()),
                                    denomination(),
                                    separator(),
                                    feeAsset(),
                                    true,
                                )}
                            </span>
                            <AmountDenominator
                                value={denomination()}
                                asset={feeAsset()}
                            />
                            <span class="fee-unit">{unit()}</span>
                        </span>
                        <br />
                        {t("fee")} (
                        <span>
                            {boltzFee().toString().replaceAll(".", separator())}
                            %
                        </span>
                        ):{" "}
                        <span class="fee-amount">
                            <span class="boltz-fee" data-testid="boltz-fee">
                                {formatAmount(
                                    boltzFeeAmount(),
                                    denomination(),
                                    separator(),
                                    feeAsset(),
                                    true,
                                )}
                            </span>
                            <AmountDenominator
                                value={denomination()}
                                asset={feeAsset()}
                            />
                            <span class="fee-unit">{unit()}</span>
                        </span>
                    </label>
                </div>
            </div>
            <RoutingFee />
        </>
    );
};

export default FeesCollapse;
