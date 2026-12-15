import { useGlobalContext } from "../context/Global";

// SwapSha B5 stage 2b (blueprint D68): the way from the Rescue tab to the
// rescue form that works from a swap's rescue file and this install's own
// nodes (src/pages/RescueWithFile.tsx). A plain link: the app's router takes
// it without loading the page again.
export const rescueWithFilePath = "/rescue/file";

const RescueWithFileLink = () => {
    const { t } = useGlobalContext();

    return (
        <div class="offline-rescue" data-testid="rescue-with-file">
            <h3>{t("rescue_with_file")}</h3>
            <p>{t("rescue_with_file_explanation")}</p>
            <a
                class="offline-rescue-link"
                data-testid="rescue-with-file-open"
                href={rescueWithFilePath}>
                {t("rescue_with_file_open")}
            </a>
        </div>
    );
};

export default RescueWithFileLink;
