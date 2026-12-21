import { Show } from "solid-js";

import { useGlobalContext } from "../context/Global";

// SwapSha B5 stage 2 (blueprint D68; the operator's choice of Dec 14): the
// offline rescue page is one file that this install serves at /rescue.html,
// for the user to save and keep with the rescue key. It is offered on the
// Rescue tab and again where a swap's rescue file is saved, since that page is
// what reads the file when this site is gone.
//
// A plain link with "download": the browser saves the file, the app's router
// leaves the link alone, and nothing of the file runs here.
export const offlineRescuePath = "/rescue.html";
export const offlineRescueName = "swapsha-offline-rescue.html";

const OfflineRescueDownload = (props: { withSwapFile?: boolean }) => {
    const { t } = useGlobalContext();

    return (
        <div class="offline-rescue" data-testid="offline-rescue">
            <Show when={!props.withSwapFile}>
                <h3>{t("offline_rescue")}</h3>
            </Show>
            <p>
                {t(
                    props.withSwapFile
                        ? "offline_rescue_with_file"
                        : "offline_rescue_explanation",
                )}
            </p>
            <a
                class="offline-rescue-link"
                data-testid="offline-rescue-download"
                href={offlineRescuePath}
                download={offlineRescueName}
                rel="external">
                {t("offline_rescue_download")}
            </a>
        </div>
    );
};

export default OfflineRescueDownload;
