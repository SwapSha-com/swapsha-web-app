#!/usr/bin/env node
/* eslint-disable no-console */
import { Buffer } from "node:buffer";
import * as child from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

// SwapSha B5 stage 2 (blueprint D68): makes the offline rescue page one file
// and checks that it is one.
//
//   node build-rescue.mjs                  build, put together, check
//   node build-rescue.mjs --from <folder> [<file>]
//                                          put together and check a build
//                                          that is already there, and write
//                                          it to <file> (dist/rescue.html)
//   node build-rescue.mjs --check <file>   check a finished rescue.html
//
// The page takes a rescue key, so two things have to hold for the file that
// goes out, and the build stops if either does not:
//
//   1. It needs no other file. One script and one style block, both in the
//      file, only tags from a short list of harmless ones, and no attribute
//      that would load anything. The SwapSha logo is drawn in the file.
//   2. It makes no requests and has no navigation code. The script holds
//      none of the calls that reach the network, build or follow a link, or
//      leave the page (a search of its text, below), and the file carries a
//      policy that makes the browser run only this script and this style, by
//      their hashes, and refuse every request.
//
// The second is checked twice on purpose: the search of the script shows
// that the page does not try, the policy stops a request if it ever did.
//
// What this does not do: the policy cannot stop the page from navigating (a
// link made and followed by a script goes out with whatever its address
// holds), and a search of text is not a proof about code. The search is wide
// and refuses what it cannot tell apart, but a hostile build or dependency
// can still be written to get past it. The one way to be sure nothing leaves
// is to open the file on a computer that is offline. The build prints the
// file's sha256 so that it can be compared with a release.

const root = path.dirname(fileURLToPath(import.meta.url));
const placeholder = "__RESCUE_POLICY__";

const sha256 = (text) =>
    createHash("sha256").update(text, "utf8").digest("base64");

export const policyFor = (script, style) =>
    [
        "default-src 'none'",
        `script-src 'sha256-${sha256(script)}'`,
        `style-src 'sha256-${sha256(style)}'`,
        "connect-src 'none'",
        "img-src 'none'",
        "form-action 'none'",
        "base-uri 'none'",
    ].join("; ");

// A setAttribute whose name is not a literal aria-* one. The page marks the
// step it is on with aria-current, which tells the browser nothing about
// addresses; any other name (href, src, ...) is refused.
const setAttributeNotAria =
    /\bsetAttribute(?:NS|Node|NodeNS)?\s*\((?!\s*(["'`])aria-[a-z]+\1\s*[,)])/;

// Names a script can reach other names through, by a computed key: with none
// of these indexed, globalThis["fe" + "tch"] cannot be written
const globalNames = "globalThis|window|self|top|parent|frames|document";
const computedOnGlobal = new RegExp(
    `\\b(?:${globalNames})\\s*(?:\\?\\.\\s*)?\\[|\\bReflect\\s*\\.\\s*get\\b`,
);

// What the script must not hold: every way a page has of asking the network
// for something, loading more code, building or following a link, or leaving
// for another address
const forbidden = [
    ["fetch", /\bfetch\s*\(/],
    ["XMLHttpRequest", /XMLHttpRequest/],
    ["WebSocket", /WebSocket/],
    ["WebTransport", /WebTransport/],
    ["EventSource", /EventSource/],
    ["RTCPeerConnection", /RTCPeerConnection/],
    ["sendBeacon", /sendBeacon/],
    ["a worker", /\bWorker\b|serviceWorker|importScripts/],
    ["import()", /\bimport\s*\(/],
    ["location", /\blocation\b/],
    ["window.open", /\bopen\s*\(/],
    ["a form being sent", /\.submit\s*\(/],
    ["storage", /localStorage|sessionStorage|indexedDB|\.cookie\b/],
    // Leaving the page needs no request: a link made and followed carries
    // whatever is in its address, and the policy does not stop that
    ["createElement", /\bcreateElement(?:NS)?\b/],
    ["a click", /\bclick\s*\(/],
    ["href", /\bhref\b/],
    ["navigation", /\bnavigat(?:ion|e)\b/],
    ["setAttribute with a name other than aria-*", setAttributeNotAria],
    [
        "markup written from text",
        /\b(?:innerHTML|outerHTML|insertAdjacentHTML|srcdoc|createContextualFragment)\b|\bdocument\s*\.\s*write(?:ln)?\b/,
    ],
    ["code made from text", /\beval\s*\(|\bFunction\s*\(/],
    ["a name looked up on the global object", computedOnGlobal],
];

// The tags the page may be made of. None of them can load or lead
// anywhere by itself; a tag that is not here stops the build, whatever it
// is. svg, g and path are for the SwapSha logo, which is drawn in the file:
// shapes only, so nothing in it can ask for a file either (no image, use,
// script or foreignObject; no href, no url()).
const allowedTags = new Set([
    ...["html", "head", "meta", "title", "body", "main", "div", "section"],
    ...["footer", "h1", "h2", "p", "ol", "li", "b", "span", "code"],
    ...["button", "label", "input", "textarea", "details", "summary"],
    ...["table", "tbody", "tr", "th", "td"],
    ...["svg", "g", "path"],
]);

// Attributes that load or lead somewhere, on any tag
const forbiddenMarkup = [
    [
        "an attribute that loads something",
        /[\s:](src|href|action|formaction|srcset|poster|data|background|ping|manifest|style)\s*=/i,
    ],
    ["a handler written into a tag", /\son[a-z]+\s*=/i],
    ["a refresh", /http-equiv\s*=\s*["']?refresh/i],
    ["a reference to something outside", /url\s*\(/i],
];

const elements = (html, tag) =>
    [
        ...html.matchAll(
            new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, "gi"),
        ),
    ].map((match) => ({
        whole: match[0],
        attributes: match[1],
        content: match[2],
    }));

/** Every reason this text is not a rescue page that stands alone */
export const problems = (html) => {
    const found = [];
    const scripts = elements(html, "script");
    const styles = elements(html, "style");

    if (scripts.length !== 1) {
        found.push(
            `the file has ${scripts.length} scripts; it has to have one`,
        );
    }
    if (styles.length !== 1) {
        found.push(
            `the file has ${styles.length} style blocks; it has to have one`,
        );
    }
    if (found.length > 0) {
        return found;
    }

    const [script] = scripts;
    const [style] = styles;

    if (/\ssrc\s*=/i.test(script.attributes)) {
        found.push("the script is loaded from another file");
    }
    for (const [name, pattern] of forbidden) {
        const at = script.content.search(pattern);
        if (at !== -1) {
            found.push(
                `the script holds ${name}: ...${script.content.slice(Math.max(0, at - 60), at + 60).replaceAll("\n", " ")}...`,
            );
        }
    }

    if (/url\s*\(|@import/i.test(style.content)) {
        found.push("the style block loads something");
    }

    const markup = html
        .replace(script.whole, "")
        .replace(style.whole, "")
        .replace(/<!--[\s\S]*?-->/g, "");
    const strange = [
        ...new Set(
            [...markup.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)]
                .map((match) => String(match[1]).toLowerCase())
                .filter((tag) => !allowedTags.has(tag)),
        ),
    ];
    if (strange.length > 0) {
        found.push(
            `the page holds a tag it has no use for: ${strange.join(", ")}`,
        );
    }
    for (const [name, pattern] of forbiddenMarkup) {
        const match = pattern.exec(markup);
        if (match !== null) {
            found.push(`the page holds ${name}: ${match[0].trim()}`);
        }
    }

    const policies = [
        ...html.matchAll(
            /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/gi,
        ),
    ];
    const expected = policyFor(script.content, style.content);
    if (policies.length !== 1) {
        found.push(
            `the file has ${policies.length} policies; it has to have one`,
        );
    } else if (policies[0][1] !== expected) {
        found.push(
            "the policy in the file does not fit its script and style: the file was changed after it was built",
        );
    } else if (html.indexOf(policies[0][0]) > html.indexOf(style.whole)) {
        found.push("the policy has to come before the style and the script");
    }

    return found;
};

/**
 * Addresses written in the script, for a person to look over
 *
 * @param {string} html
 * @returns {string[]}
 */
export const addresses = (html) => {
    const [script] = elements(html, "script");
    /** @type {Set<string>} */
    const listed = new Set();
    for (const match of (script?.content ?? "").matchAll(
        /\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/g,
    )) {
        listed.add(String(match[0]));
    }
    return [...listed].sort();
};

const filesIn = (folder) =>
    fs
        .readdirSync(folder, { withFileTypes: true, recursive: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));

/** One page from what the build gave: its html and its one script */
export const assemble = (folder) => {
    const files = filesIn(folder);
    const pages = files.filter((file) => file.endsWith(".html"));
    const scripts = files.filter((file) => /\.m?js$/.test(file));
    const others = files.filter(
        (file) => !pages.includes(file) && !scripts.includes(file),
    );

    if (pages.length !== 1 || scripts.length !== 1 || others.length > 0) {
        throw new Error(
            `the build has to give one page and one script, and gave:\n  ${files
                .map((file) => path.relative(folder, file))
                .join("\n  ")}`,
        );
    }

    let html = fs.readFileSync(pages[0], "utf8");
    // A script inside a page ends at the first "</script", wherever it is
    const code = fs
        .readFileSync(scripts[0], "utf8")
        .trim()
        .replaceAll(/<\/(script)/gi, "<\\/$1")
        .replaceAll("<!--", "<\\!--");

    const tags = [
        ...html.matchAll(/<script\b[^>]*\ssrc="[^"]*"[^>]*>\s*<\/script>/gi),
    ];
    if (tags.length !== 1) {
        throw new Error(
            `the built page has to load one script, and loads ${tags.length}`,
        );
    }
    if (!html.includes(placeholder)) {
        throw new Error("the built page has no place for its policy");
    }

    // A function, so that nothing in the code is read as a pattern
    html = html.replace(
        tags[0][0],
        () => `<script type="module">\n${code}\n</script>`,
    );

    const [script] = elements(html, "script");
    const [style] = elements(html, "style");
    if (script === undefined || style === undefined) {
        throw new Error("the built page has no script or no style block");
    }
    return html.replace(placeholder, () =>
        policyFor(script.content, style.content),
    );
};

const report = (file, html) => {
    const found = problems(html);
    if (found.length > 0) {
        console.error(`\n${file} is NOT a rescue page that stands alone:`);
        for (const problem of found) {
            console.error(`  - ${problem}`);
        }
        return false;
    }

    console.log(
        `\n${file}: ${(Buffer.byteLength(html) / 1024).toFixed(0)} kB, one file.`,
    );
    console.log(
        "  It loads nothing, makes no requests, and its script has no navigation code (a search of its text).",
    );
    console.log(
        "  Its policy lets the browser run this script and this style only, and no request.",
    );
    console.log(
        "  That is not a proof: open the file on a computer that is offline to be sure nothing leaves.",
    );
    const listed = addresses(html);
    if (listed.length > 0) {
        console.log(
            "  Addresses written in the script (text only; nothing can open them):",
        );
        for (const address of listed) {
            console.log(`    ${address}`);
        }
    }
    console.log(
        `  sha256 of the file: ${createHash("sha256").update(html, "utf8").digest("hex")}`,
    );
    return true;
};

const main = () => {
    const [mode, target, to] = process.argv.slice(2);

    if (mode === "--check") {
        if (target === undefined) {
            throw new Error("--check needs the file to check");
        }
        process.exitCode = report(target, fs.readFileSync(target, "utf8"))
            ? 0
            : 1;
        return;
    }

    let out = path.join(root, "dist", "rescue.html");
    let folder = path.join(root, "dist", "rescue-build");
    if (mode === "--from") {
        if (target === undefined) {
            throw new Error("--from needs the folder of the build");
        }
        folder = path.resolve(target);
        out = to === undefined ? out : path.resolve(to);
    } else if (mode !== undefined) {
        throw new Error(`"${mode}" is not something this script knows`);
    } else {
        child.execFileSync(
            process.execPath,
            [
                path.join(root, "node_modules", "vite", "bin", "vite.js"),
                "build",
                "--config",
                "vite.rescue.config.mjs",
            ],
            { cwd: root, stdio: "inherit" },
        );
    }

    const html = assemble(folder);
    if (!report(path.relative(process.cwd(), out), html)) {
        // Nothing is written: no install ships a page that failed its check
        fs.rmSync(out, { force: true });
        process.exitCode = 1;
        return;
    }

    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, html);
    if (mode !== "--from") {
        fs.rmSync(folder, { recursive: true, force: true });
    }
};

if (
    process.argv[1] !== undefined &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    try {
        main();
    } catch (error) {
        console.error(
            `\nThe offline rescue page was not built: ${error instanceof Error ? error.message : String(error)}`,
        );
        process.exitCode = 1;
    }
}
