import { BigNumber } from "bignumber.js";
import { getPairs } from "boltz-swaps/client";
import { SwapType } from "boltz-swaps/types";
import { Show, createMemo, createResource } from "solid-js";

import CopyButton from "../components/CopyButton";
import QrCode from "../components/QrCode";
import { getAssetLabel } from "../consts/Assets";
import { useGlobalContext } from "../context/Global";
import { sendLimits } from "../utils/calculate";
import { formatAmount, formatDenomination } from "../utils/denomination";
import { getPair, isMobile } from "../utils/helper";
import { formatQuoteDeadline, quoteMinutes } from "../utils/quote";
import CopyBox from "./CopyBox";
import LoadingSpinner from "./LoadingSpinner";
import OptimizedRoute from "./OptimizedRoute";

const PayOnchain = (props: {
    type: SwapType;
    assetSend: string;
    assetReceive: string;
    expectedAmount: number;
    address: string;
    bip21: string;
    /** When the swap was made: a chain swap's price stands 20 minutes */
    madeAt?: number;
}) => {
    const { t, denomination, separator, setPairs, pairs } = useGlobalContext();

    const [pairsFetch] = createResource(async () => {
        if (pairs() !== undefined) {
            return pairs();
        }

        const p = await getPairs();
        setPairs(p);
        return p;
    });

    const headerText = createMemo(() => {
        const denom = formatDenomination(denomination(), props.assetSend);

        if (props.expectedAmount > 0) {
            return t("send_to", {
                denomination: denom,
                amount: formatAmount(
                    BigNumber(props.expectedAmount),
                    denomination(),
                    separator(),
                    props.assetSend,
                ),
            });
        }

        if (pairs() === undefined) {
            return "";
        }

        const pair = getPair(
            pairs(),
            props.type,
            props.assetSend,
            props.assetReceive,
        );
        if (pair === undefined) {
            return "";
        }
        // SwapSha (D19): a BTC amount counts at the rate against the limits
        const limits =
            props.type === SwapType.Chain
                ? sendLimits(pair.limits, pair.rate, props.assetSend)
                : pair.limits;
        return t("send_between", {
            denomination: denom,
            min: formatAmount(
                BigNumber(limits.minimal),
                denomination(),
                separator(),
                props.assetSend,
            ),
            max: formatAmount(
                BigNumber(limits.maximal),
                denomination(),
                separator(),
                props.assetSend,
            ),
        });
    });

    return (
        <Show
            when={!pairsFetch.loading || headerText() === ""}
            fallback={<LoadingSpinner />}>
            <div>
                <h2>{headerText()}</h2>
                <OptimizedRoute />
                <hr />
                <a href={props.bip21}>
                    <QrCode asset={props.assetSend} data={props.bip21} />
                </a>
                <hr />
                {/* Groups of 5 characters make the address easier to compare */}
                <CopyBox value={props.address} groupSize={5} />
                {/* Review finding L1 (Dec 18): both chains use the same
                    address format and the same kind of link, so the page
                    says which chain this payment belongs on */}
                <Show when={props.madeAt}>
                    {(madeAt) => (
                        <p class="pay-deadline" data-testid="pay-deadline">
                            <strong>
                                {t("pay_deadline", {
                                    minutes: quoteMinutes,
                                    time: formatQuoteDeadline(madeAt()),
                                })}
                            </strong>{" "}
                            {t("pay_deadline_why")}
                        </p>
                    )}
                </Show>
                <p class="pay-chain-only" data-testid="pay-chain-only">
                    <strong>
                        {t("pay_chain_only", {
                            chain: getAssetLabel(props.assetSend),
                        })}
                    </strong>{" "}
                    {t("pay_chain_only_why")}
                </p>
                <hr class="spacer" />
                <p class="pay-chain-only">{t("warning_expiry")}</p>
                <Show when={isMobile()}>
                    <hr />
                    <a href={props.bip21} class="btn btn-light">
                        {t("open_in_wallet")}
                    </a>
                </Show>
                <hr />
                <div class="btns" data-testid="pay-onchain-buttons">
                    <Show when={props.expectedAmount > 0}>
                        <CopyButton
                            label="copy_amount"
                            data={() =>
                                formatAmount(
                                    BigNumber(props.expectedAmount),
                                    denomination(),
                                    separator(),
                                    props.assetSend,
                                )
                            }
                        />
                    </Show>

                    <CopyButton label="copy_address" data={props.address} />
                    <CopyButton label="copy_bip21" data={props.bip21} />
                </div>
            </div>
        </Show>
    );
};

export default PayOnchain;
