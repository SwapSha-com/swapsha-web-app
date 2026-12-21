import { useGlobalContext } from "../context/Global";
import { downloadRescueFile } from "../utils/backup";
import { formatError } from "../utils/errors";
import { emphasize } from "../utils/strings";
import Warning from "./Warning";

type BackupDownloadContentProps = {
    onFileDownloaded: () => void;
    onMnemonicRequested: () => void;
};

const BackupDownloadContent = (props: BackupDownloadContentProps) => {
    const { t, rescueFile, notify } = useGlobalContext();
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
            <h2>{t("download_rescue_key")}</h2>
            <h4>{t("download_rescue_key_subline")}</h4>
            <p>
                {t("download_rescue_key_subline_second")} <br />
                {t("download_rescue_key_subline_backup")}
            </p>
            <Warning />
            <p>
                {emphasize(t("download_rescue_key_subline_save"))}
                <br />
                {emphasize(t("download_rescue_key_subline_warning"))}
            </p>
            <div class="btns">
                <button class="btn" onClick={downloadKey}>
                    {t("download_new_key")}
                </button>
            </div>
            {/* SwapSha (Dec 20): the 12 words are offered on every device.
                Upstream showed them only inside mobile wallet browsers, and
                SwapSha at first only where the browser named a phone. A
                browser that cannot save a file, or that names another
                system than the one it runs on (Tor Browser does), left its
                user with no way past this step. */}
            <p class="no-file-hint">{t("download_rescue_key_no_file")}</p>
            <button
                class="btn btn-light"
                data-testid="show-mnemonic-backup"
                onClick={() => props.onMnemonicRequested()}>
                {t("show_rescue_key_instead")}
            </button>
        </>
    );
};

export default BackupDownloadContent;
