import { hex } from "@scure/base";
import { useNavigate } from "@solidjs/router";
import { BigNumber } from "bignumber.js";
import { getSubmarinePreimage } from "boltz-swaps/client";
import { assertPreimageHash, decodeInvoice } from "boltz-swaps/invoice";
import { SwapType } from "boltz-swaps/types";
import log from "loglevel";
import {
    type Accessor,
    Show,
    createEffect,
    createResource,
    createSignal,
} from "solid-js";

import LoadingSpinner from "../components/LoadingSpinner";
import TxId from "../components/TxId";
import { getAssetLabel } from "../consts/Assets";
import { useGlobalContext } from "../context/Global";
import { usePayContext } from "../context/Pay";
import { useModifySwap } from "../hooks/useModifySwap";
import { formatAmount, formatDenomination } from "../utils/denomination";
import { formatError } from "../utils/errors";
import {
    type ChainSwap,
    type ReverseSwap,
    type SubmarineSwap,
    getFinalAssetReceive,
} from "../utils/swapCreator";
import Broadcasting from "./Broadcasting";

// SwapSha: the Lightning payment's preimage is still fetched, checked against
// the invoice and stored as proof of payment; upstream's link to an outside
// validation site is gone (D36 item 7).
const TransactionClaimed = (props: {
    /**
     * For a chain swap: whether the claim has its first confirmation. Until
     * then the page says the claim is sent, not that the coins are received
     * (a tester, Dec 22).
     */
    arrived?: Accessor<boolean>;
}) => {
    const navigate = useNavigate();

    const { notify, t, denomination, separator } = useGlobalContext();
    const { swap } = usePayContext();
    const modifySwap = useModifySwap();

    const [claimBroadcast, setClaimBroadcast] = createSignal<
        boolean | undefined
    >(undefined);

    createResource(async () => {
        const submarine = swap() as SubmarineSwap;
        if (submarine?.type !== SwapType.Submarine) {
            return undefined;
        }

        if (submarine.preimage !== undefined) {
            return submarine.preimage;
        }

        const res = await getSubmarinePreimage(submarine.id);
        try {
            assertPreimageHash(
                decodeInvoice(submarine.invoice).preimageHash,
                hex.decode(res.preimage),
            );
        } catch (e) {
            log.error("Preimage check failed", e);
            notify("error", formatError(e));
            return undefined;
        }

        await modifySwap<SubmarineSwap>(submarine.id, (s) => {
            s.preimage = res.preimage;
        });
        return res.preimage;
    });

    createEffect(() => {
        const s = swap();
        if (s === undefined || s === null) {
            return;
        }

        // For reverse swaps, make sure the claim transaction was broadcast
        setClaimBroadcast(
            s.type !== SwapType.Reverse || s.claimTx !== undefined,
        );
    });

    const receiveAmount = () => {
        const current = swap() as ChainSwap | ReverseSwap | SubmarineSwap;
        return formatAmount(
            BigNumber(current.receiveAmount ?? 0),
            denomination(),
            separator(),
            getFinalAssetReceive(current),
        );
    };

    const receiveDenomination = () =>
        formatDenomination(denomination(), getFinalAssetReceive(swap()!));

    const claimOnItsWay = () => {
        const current = swap();
        return props.arrived !== undefined &&
            !props.arrived() &&
            current !== null &&
            current.type === SwapType.Chain &&
            current.claimTx !== undefined
            ? { id: current.claimTx, asset: current.assetReceive }
            : undefined;
    };

    return (
        <div>
            <Show when={claimOnItsWay()}>
                {(claim) => (
                    <div data-testid="claim-sent">
                        <h2>{t("claim_sent")}</h2>
                        <p>
                            {t("claim_sent_sub", {
                                chain: getAssetLabel(claim().asset),
                            })}
                        </p>
                        <TxId
                            label="tx_id_claim"
                            id={claim().id}
                            asset={claim().asset}
                        />
                        <LoadingSpinner />
                    </div>
                )}
            </Show>
            <Show when={claimOnItsWay() === undefined} fallback={<></>}>
                <Show
                    when={claimBroadcast() === true}
                    fallback={<Broadcasting />}>
                    <h2>{t("congrats")}</h2>
                    <p>
                        {t("successfully_swapped", {
                            amount: receiveAmount(),
                            denomination: receiveDenomination(),
                        })}
                    </p>
                    <hr />
                    <span class="btn" onClick={() => navigate("/swap")}>
                        {t("new_swap")}
                    </span>
                </Show>
            </Show>
        </div>
    );
};

export default TransactionClaimed;
