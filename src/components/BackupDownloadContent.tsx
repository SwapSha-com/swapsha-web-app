import { Show } from "solid-js";

import { useGlobalContext } from "../context/Global";
import { downloadRescueFile } from "../utils/backup";
import { formatError } from "../utils/errors";
import { isMobile } from "../utils/helper";
import { emphasize } from "../utils/strings";
import Warning from "./Warning";

type BackupDownloadContentProps = {
    onFileDownloaded: () => void;
    onMnemonicRequested: () => void;
};

const BackupDownloadContent = (props: BackupDownloadContentProps) => {
    const { t, rescueFile, notify } = useGlobalContext();
    // SwapSha: upstream offered the 12 words only inside mobile wallet
    // browsers (no file download there). With no wallet browsers (D52), offer
    // them on any phone, where saving a file is awkward.
    const isMobileWalletBrowser = () => isMobile();
    const downloadKey = () => {
        try {
            downloadRescueFile(rescueFile);
            props.onFileDownloaded();
        } catch (e) {
            notify("error", formatError(e));
        }
    };

    return (
        <>
            <h2>{t("download_boltz_rescue_key")}</h2>
            <h4>{t("download_boltz_rescue_key_subline")}</h4>
            <p>
                {t("download_boltz_rescue_key_subline_second")} <br />
                {t("download_boltz_rescue_key_subline_backup")}
            </p>
            <Warning />
            <p>
                {emphasize(t("download_boltz_rescue_key_subline_save"))}
                <br />
                {emphasize(t("download_boltz_rescue_key_subline_warning"))}
            </p>
            <div class="btns">
                <button class="btn" onClick={downloadKey}>
                    {t("download_new_key")}
                </button>
            </div>
            <Show when={isMobileWalletBrowser()}>
                <button
                    class="btn btn-light"
                    data-testid="show-mnemonic-backup"
                    onClick={() => props.onMnemonicRequested()}>
                    {t("show_rescue_key_instead")}
                </button>
            </Show>
        </>
    );
};

export default BackupDownloadContent;
