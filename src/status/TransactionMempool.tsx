import { SwapType } from "boltz-swaps/types";
import { type Accessor, Show } from "solid-js";

import LoadingSpinner from "../components/LoadingSpinner";
import { useGlobalContext } from "../context/Global";
import { usePayContext } from "../context/Pay";
import { chainStageOf, paymentOf } from "../utils/chainStage";
import type { ChainSwap, SomeSwap } from "../utils/swapCreator";
import Broadcasting from "./Broadcasting";
import ChainSwapStage, { ChainClaiming } from "./ChainSwapStage";

const TransactionMempool = (props: {
    swap: Accessor<SomeSwap | null>;
    /** The swap's status; with it a chain swap is shown by its stage */
    status?: string;
}) => {
    const { t } = useGlobalContext();
    const { isSwapClaiming, swapStatusTransaction } = usePayContext();

    const claimingNow = () => {
        const currentSwap = props.swap();
        return (
            currentSwap !== null &&
            (isSwapClaiming(currentSwap.id) ||
                currentSwap.claimTx !== undefined)
        );
    };

    const stage = () => {
        const currentSwap = props.swap();
        return currentSwap !== null && currentSwap.type === SwapType.Chain
            ? chainStageOf(currentSwap as ChainSwap, props.status)
            : undefined;
    };

    return (
        <Show
            when={!claimingNow()}
            fallback={
                <Show when={stage()} fallback={<Broadcasting />}>
                    <ChainClaiming />
                </Show>
            }>
            <Show
                when={stage()}
                fallback={
                    <div>
                        <h2>{t("tx_in_mempool")}</h2>
                        <p>{t("tx_in_mempool_subline")}</p>
                        <Show when={props.swap()?.type === SwapType.Chain}>
                            <h3>{t("tx_in_mempool_warning")}</h3>
                        </Show>
                        <LoadingSpinner />
                    </div>
                }>
                {(current) => (
                    <ChainSwapStage
                        swapId={props.swap()!.id}
                        stage={current()}
                        payment={paymentOf(
                            props.swap() as ChainSwap,
                            props.status,
                            swapStatusTransaction().id,
                        )}
                    />
                )}
            </Show>
        </Show>
    );
};

export default TransactionMempool;
