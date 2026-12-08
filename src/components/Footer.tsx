import { BsGithub } from "solid-icons/bs";
import { Show } from "solid-js";

import { config } from "../config";
import { useGlobalContext } from "../context/Global";
import "../style/footer.scss";
import ExternalLink from "./ExternalLink";

// SwapSha: the source code link, the onion address when one is configured,
// and the build. Upstream's social, partner, branding, status and regtest
// links were Boltz's own, and so was its credit line (D55).
const Footer = () => {
    const { t } = useGlobalContext();

    return (
        <footer>
            <div class="socials">
                <ExternalLink
                    title="GitHub"
                    class="github"
                    href={config.githubUrl}>
                    <BsGithub size={22} color="#22374F" />
                </ExternalLink>
            </div>
            <Show when={config.torUrl}>
                <p class="footer-nav">
                    <ExternalLink href={config.torUrl!}>
                        {t("onion")}
                    </ExternalLink>
                </p>
            </Show>
            <p class="version">
                {t("version")}: {__APP_VERSION__}, {t("commithash")}:{" "}
                <ExternalLink
                    href={`${config.repoUrl}/commit/${__GIT_COMMIT__}`}>
                    {__GIT_COMMIT__}
                </ExternalLink>
            </p>
        </footer>
    );
};
export default Footer;
