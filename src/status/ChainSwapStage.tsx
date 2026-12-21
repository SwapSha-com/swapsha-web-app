import { For, Show } from "solid-js";

import LoadingSpinner from "../components/LoadingSpinner";
import { useGlobalContext } from "../context/Global";
import { usePayContext } from "../context/Pay";
import { type ChainStage, chainStageCount } from "../utils/chainStage";
import Broadcasting from "./Broadcasting";

/** "Step 3 of 4" */
export const ChainStep = (props: { step: number }) => {
    const { t } = useGlobalContext();
    return (
        <p class="chain-step" data-testid="chain-step">
            {t("chain_step", { step: props.step, steps: chainStageCount })}
        </p>
    );
};

/** The last stage: the page is sending the claim */
export const ChainClaiming = () => (
    <>
        <ChainStep step={chainStageCount} />
        <Broadcasting />
    </>
);

// Where a chain swap stands, in its own words (see utils/chainStage.ts),
// with the confirmations of the provider's lockup as they come in.
const ChainSwapStage = (props: { swapId: string; stage: ChainStage }) => {
    const { t } = useGlobalContext();
    const { claimWait } = usePayContext();

    const wait = () => claimWait(props.swapId);
    const progress = () => {
        const current = wait();
        return props.stage.showsProgress &&
            current?.confirmations !== undefined &&
            current.needed !== undefined
            ? { have: current.confirmations, needed: current.needed }
            : undefined;
    };
    // A wait that is not about confirmations: a node not answering or not
    // in sync, fees above the limit
    const otherWait = () => {
        const current = wait();
        return current !== undefined && current.needed === undefined
            ? current.message
            : undefined;
    };

    return (
        <div data-testid="chain-swap-stage">
            <ChainStep step={props.stage.step} />
            <h2>{t(props.stage.title)}</h2>
            <For each={props.stage.lines}>
                {(line) => <p>{t(line.key, line.params)}</p>}
            </For>
            <Show when={progress()}>
                {(shown) => (
                    <p class="chain-progress" data-testid="chain-progress">
                        {t("chain_locked_progress", shown())}
                    </p>
                )}
            </Show>
            <Show when={otherWait()}>
                {(message) => (
                    <p class="chain-wait" data-testid="chain-wait">
                        {message()}
                    </p>
                )}
            </Show>
            <h3>{t("tx_in_mempool_warning")}</h3>
            <LoadingSpinner />
        </div>
    );
};

export default ChainSwapStage;
