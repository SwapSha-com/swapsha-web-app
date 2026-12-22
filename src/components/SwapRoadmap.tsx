import { For, Show } from "solid-js";

import { useGlobalContext } from "../context/Global";
import type { RoadmapStep } from "../utils/chainRoadmap";

// The steps of a chain swap, ticked as they are done (utils/chainRoadmap.ts)
const SwapRoadmap = (props: { steps: RoadmapStep[] }) => {
    const { t } = useGlobalContext();

    return (
        <div class="swap-roadmap" data-testid="swap-roadmap">
            <p class="swap-roadmap-title">{t("roadmap_title")}</p>
            <ol>
                <For each={props.steps}>
                    {(step) => (
                        <li
                            class={`roadmap-step roadmap-${step.state}`}
                            data-testid={`roadmap-step-${step.n}`}
                            aria-current={
                                step.state === "now" ? "step" : undefined
                            }>
                            <span class="roadmap-bubble" aria-hidden="true">
                                {step.state === "done" ? "\u2713" : step.n}
                            </span>
                            <span class="roadmap-text">
                                <span class="roadmap-label">
                                    {t(step.key, step.params)}
                                </span>
                                <Show when={step.note}>
                                    {(note) => (
                                        <span class="roadmap-note">
                                            {t(note().key, note().params)}
                                        </span>
                                    )}
                                </Show>
                            </span>
                        </li>
                    )}
                </For>
            </ol>
            <p class="swap-roadmap-foot">{t("roadmap_keep_open")}</p>
        </div>
    );
};

export default SwapRoadmap;
