// SwapSha B5 stage 2b (blueprint D68): the rescue page's own markup and
// style, taken out of rescue.html so that the swap page can show the same
// form inside itself, in a shadow root. One form, one look, two places: the
// offline file, and the swap page's Rescue tab with the own nodes at hand.

const part = (html: string, tag: string) => {
    const found = new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, "i").exec(html);
    if (found === null) {
        throw new Error(`the rescue page has no ${tag}`);
    }
    return found[0];
};

/**
 * What goes into the shadow root: the page's style and its main part. The
 * page's script, its policy and everything else of the file are left out.
 * In a shadow root there is no page of its own, so what the style says for
 * the page (:root, body) is said for the host.
 */
export const embeddedRescuePage = (html: string): string => {
    const style = part(html, "style")
        .replaceAll(":root {", ":host {")
        .replace(/(^|\n)(\s*)body \{/, "$1$2:host {")
        .replace(
            "</style>",
            ":host { display: block; text-align: left; }\n</style>",
        );
    return `${style}\n${part(html, "main")}`;
};
