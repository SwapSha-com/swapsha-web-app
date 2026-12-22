import { SwapType } from "boltz-swaps/types";
import { type Accessor, Show } from "solid-js";

import LoadingSpinner from "../components/LoadingSpinner";
import { useGlobalContext } from "../context/Global";
import { usePayContext } from "../context/Pay";
import { chainStageOf, paymentOf } from "../utils/chainStage";
import type { ChainSwap, SomeSwap } from "../utils/swapCreator";
import ChainSwapStage, { ChainClaiming } from "./ChainSwapStage";

// SwapSha: on-chain claims are made by the page itself (SwapChecker); this
// status only says a lockup is confirmed. Upstream's Ethereum claim flows
// (router, DEX hops, bridges) are gone (D52).
//
// Dec 21: for a chain swap "confirmed" is two different moments, the user's
// payment and the provider's lockup, and neither is "claiming now". With the
// swap and its status given, each is shown by its stage.
const TransactionConfirmed = (props: {
    swap?: Accessor<SomeSwap | null>;
    status?: string;
}) => {
    const { t } = useGlobalContext();
    const { isSwapClaiming, swapStatusTransaction } = usePayContext();

    const chainSwap = () => {
        const currentSwap = props.swap?.() ?? null;
        return currentSwap !== null && currentSwap.type === SwapType.Chain
            ? (currentSwap as ChainSwap)
            : undefined;
    };
    const stage = () => {
        const currentSwap = chainSwap();
        return currentSwap === undefined
            ? undefined
            : chainStageOf(currentSwap, props.status);
    };
    const claimingNow = () => {
        const currentSwap = chainSwap();
        return (
            currentSwap !== undefined &&
            (isSwapClaiming(currentSwap.id) ||
                currentSwap.claimTx !== undefined)
        );
    };

    return (
        <Show
            when={stage()}
            fallback={
                <div>
                    <h2>{t("tx_confirmed")}</h2>
                    <p>{t("tx_ready_to_claim")}</p>
                    <LoadingSpinner />
                </div>
            }>
            {(current) => (
                <Show when={!claimingNow()} fallback={<ChainClaiming />}>
                    <ChainSwapStage
                        swapId={chainSwap()!.id}
                        stage={current()}
                        payment={paymentOf(
                            chainSwap()!,
                            props.status,
                            swapStatusTransaction().id,
                        )}
                    />
                </Show>
            )}
        </Show>
    );
};

export default TransactionConfirmed;
