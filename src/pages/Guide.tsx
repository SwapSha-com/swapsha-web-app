import { A } from "@solidjs/router";
import { For } from "solid-js";

import SettingsCog from "../components/settings/SettingsCog";
import { useGlobalContext } from "../context/Global";
import type { DictKey } from "../i18n/i18n";
import { checkCoinsPath } from "../utils/coinCheck";

// SwapSha D77 (the operator, Dec 19): during the January test, people reach
// this swap page through its Tor address and see nothing of the package's own
// instructions. This is what they need to know, in the page itself.

export const guidePath = "/guide";

type Section = {
    title: DictKey;
    paragraphs: DictKey[];
    link?: { href: string; label: DictKey };
};

export const guideSections: Section[] = [
    {
        title: "guide_what_title",
        paragraphs: ["guide_what_1", "guide_what_2"],
    },
    {
        title: "guide_trust_title",
        paragraphs: ["guide_trust_1", "guide_trust_2"],
    },
    {
        title: "guide_key_title",
        paragraphs: [
            "guide_key_1",
            "guide_key_2",
            "guide_key_no_file",
            "guide_key_3",
        ],
        link: { href: "/rescue", label: "rescue" },
    },
    {
        title: "guide_coins_title",
        paragraphs: ["guide_coins_1", "guide_coins_2", "guide_coins_3"],
        link: { href: checkCoinsPath, label: "check_coins" },
    },
    {
        title: "guide_time_title",
        paragraphs: ["guide_time_1", "guide_time_2", "guide_time_3"],
    },
    {
        title: "guide_refused_title",
        paragraphs: ["guide_refused_1", "guide_refused_2"],
    },
    {
        title: "guide_failed_title",
        paragraphs: ["guide_failed_1", "guide_failed_2"],
        link: { href: "/rescue", label: "rescue" },
    },
    {
        title: "guide_fees_title",
        paragraphs: ["guide_fees_1"],
    },
    {
        title: "guide_report_title",
        paragraphs: ["guide_report_1"],
    },
];

const Guide = () => {
    const { t } = useGlobalContext();

    return (
        <div class="frame guide" data-testid="guide">
            <header>
                <SettingsCog />
                <h2 class="frame-title">{t("guide")}</h2>
            </header>
            <p class="guide-lead">{t("guide_lead")}</p>
            <For each={guideSections}>
                {(section) => (
                    <section>
                        <h3>{t(section.title)}</h3>
                        <For each={section.paragraphs}>
                            {(paragraph) => <p>{t(paragraph)}</p>}
                        </For>
                        {section.link !== undefined && (
                            <p>
                                <A href={section.link.href}>
                                    {t(section.link.label)}
                                </A>
                            </p>
                        )}
                    </section>
                )}
            </For>
        </div>
    );
};

export default Guide;
