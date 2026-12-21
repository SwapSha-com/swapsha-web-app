import { Show, createSignal } from "solid-js";

import { useGlobalContext } from "../context/Global";
import { useModifySwap } from "../hooks/useModifySwap";
import { formatError } from "../utils/errors";
import type { ChainSwap } from "../utils/swapCreator";
import {
    buildSwapRescueFile,
    downloadSwapRescueFile,
} from "../utils/swapRescueFile";
import OfflineRescueDownload from "./OfflineRescueDownload";

/** The swap's rescue file as text: what a saved file holds, to the letter */
export const swapRescueFileText = (swap: ChainSwap): string =>
    JSON.stringify(buildSwapRescueFile(swap), null, 2);

// SwapSha B5 (D68): before the page shows where to pay, the user saves the
// swap's rescue file. With the rescue key, that file is what a refund or a
// claim needs when the provider is gone.
//
// Dec 20 (the operator): where a browser cannot save a file, the file's text is
// shown to copy. The step is not skipped: the user still leaves it holding
// everything a rescue needs. The rescue form takes the text back under "or
// paste its text".
const SwapRescueFileStep = (props: { swap: ChainSwap }) => {
    const { t, notify } = useGlobalContext();
    const modifySwap = useModifySwap();
    const [text, setText] = createSignal<string | undefined>(undefined);
    const [copyStatus, setCopyStatus] = createSignal<
        "swap_rescue_text_copied" | "swap_rescue_text_not_copied" | undefined
    >(undefined);
    let field: HTMLTextAreaElement | undefined;

    const save = async () => {
        try {
            downloadSwapRescueFile(props.swap);
            await modifySwap(props.swap.id, (swap) => {
                swap.rescueFileSaved = true;
            });
        } catch (e) {
            notify("error", formatError(e));
        }
    };

    const showText = () => {
        try {
            setText(swapRescueFileText(props.swap));
        } catch (e) {
            notify("error", formatError(e));
        }
    };

    const copyText = async () => {
        const whole = text();
        if (whole === undefined) {
            return;
        }
        try {
            await navigator.clipboard.writeText(whole);
            setCopyStatus("swap_rescue_text_copied");
        } catch {
            // No clipboard here (or not allowed): the text is selected, so
            // the browser's own "copy" takes all of it
            field?.focus();
            field?.select();
            setCopyStatus("swap_rescue_text_not_copied");
        }
    };

    const textSaved = async () => {
        try {
            await modifySwap(props.swap.id, (swap) => {
                swap.rescueFileSaved = true;
            });
        } catch (e) {
            notify("error", formatError(e));
        }
    };

    return (
        <>
            <h2>{t("swap_rescue_file")}</h2>
            <h4>{t("swap_rescue_file_subline")}</h4>
            <p>{t("swap_rescue_file_explanation")}</p>
            <p>{t("swap_rescue_file_no_key")}</p>
            <div class="btns">
                <button
                    class="btn"
                    data-testid="save-swap-rescue-file"
                    onClick={save}>
                    {t("swap_rescue_file_save")}
                </button>
            </div>
            <Show
                when={text() !== undefined}
                fallback={
                    <>
                        <p class="no-file-hint">{t("swap_rescue_text_hint")}</p>
                        <button
                            class="btn btn-light"
                            data-testid="show-swap-rescue-text"
                            onClick={showText}>
                            {t("swap_rescue_text_show")}
                        </button>
                    </>
                }>
                <div class="swap-rescue-text" data-testid="swap-rescue-text">
                    <p>{t("swap_rescue_text_explanation")}</p>
                    <textarea
                        ref={field}
                        data-testid="swap-rescue-text-field"
                        readOnly
                        rows={8}
                        spellcheck={false}
                        value={text()}
                        onFocus={(event) => event.currentTarget.select()}
                    />
                    <button
                        class="btn btn-light"
                        data-testid="copy-swap-rescue-text"
                        onClick={copyText}>
                        {t("swap_rescue_text_copy")}
                    </button>
                    <p
                        class="swap-rescue-text-status"
                        data-testid="swap-rescue-text-status"
                        role="status">
                        <Show when={copyStatus()}>
                            {(status) => t(status())}
                        </Show>
                    </p>
                    <div class="btns">
                        <button
                            class="btn"
                            data-testid="swap-rescue-text-saved"
                            onClick={textSaved}>
                            {t("swap_rescue_text_saved")}
                        </button>
                    </div>
                </div>
            </Show>
            <OfflineRescueDownload withSwapFile />
        </>
    );
};

export default SwapRescueFileStep;
