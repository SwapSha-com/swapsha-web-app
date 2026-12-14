import { useGlobalContext } from "../context/Global";
import { useModifySwap } from "../hooks/useModifySwap";
import { formatError } from "../utils/errors";
import type { ChainSwap } from "../utils/swapCreator";
import { downloadSwapRescueFile } from "../utils/swapRescueFile";
import OfflineRescueDownload from "./OfflineRescueDownload";

// SwapSha B5 (D68): before the page shows where to pay, the user saves the
// swap's rescue file. With the rescue key, that file is what a refund or a
// claim needs when the provider is gone.
const SwapRescueFileStep = (props: { swap: ChainSwap }) => {
    const { t, notify } = useGlobalContext();
    const modifySwap = useModifySwap();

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
            <OfflineRescueDownload withSwapFile />
        </>
    );
};

export default SwapRescueFileStep;
