import * as child from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

// build-rescue.mjs makes the offline rescue page one file and refuses a page
// that is not one, or that could ask the network for something. Run here as
// the build runs it, on a stand-in for what vite gives.

const script = path.join(process.cwd(), "build-rescue.mjs");
const page = fs
    .readFileSync(path.join(process.cwd(), "rescue.html"), "utf8")
    .replace(
        '<script type="module" src="/src/rescue/entry.ts"></script>',
        '<script type="module" crossorigin src="./assets/rescue-1a2b3c.js"></script>',
    );

// Words a rescue key can hold, and a script's own end, must not trip it
const program =
    'const words = "fetch document open window";\nconst end = "</script>";\nconsole.log(words, end, "$&");\n';

const run = (...args: string[]) => {
    const done = child.spawnSync(process.execPath, [script, ...args], {
        encoding: "utf8",
    });
    return { code: done.status, said: `${done.stdout}${done.stderr}` };
};

describe("the offline rescue page's build (B5 stage 2, D68)", () => {
    let folder: string;
    let built: string;
    let out: string;

    const makeBuild = (name: string, files: Record<string, string>) => {
        const at = path.join(folder, name);
        for (const [file, text] of Object.entries(files)) {
            fs.mkdirSync(path.dirname(path.join(at, file)), {
                recursive: true,
            });
            fs.writeFileSync(path.join(at, file), text);
        }
        return at;
    };

    beforeAll(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), "rescue-build-"));
        out = path.join(folder, "rescue.html");
        const from = makeBuild("good", {
            "rescue.html": page,
            "assets/rescue-1a2b3c.js": program,
        });
        expect(run("--from", from, out).code).toEqual(0);
        built = fs.readFileSync(out, "utf8");
    });

    afterAll(() => {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    test("puts the script into the page, whole", () => {
        expect(built).toContain(
            '<script type="module">\nconst words = "fetch document open window";\nconst end = "<\\/script>";\nconsole.log(words, end, "$&");\n</script>',
        );
        expect(built).not.toMatch(/\ssrc\s*=/);
        expect(built).not.toContain("__RESCUE_POLICY__");
    });

    test("writes a policy that names the script and the style by hash", () => {
        const policy =
            /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(
                built,
            )![1];
        expect(policy).toMatch(
            /^default-src 'none'; script-src 'sha256-[A-Za-z0-9+/]{43}='; style-src 'sha256-[A-Za-z0-9+/]{43}='; connect-src 'none'; img-src 'none'; form-action 'none'; base-uri 'none'$/,
        );
    });

    test("passes its own check", () => {
        const checked = run("--check", out);
        expect(checked.code).toEqual(0);
        expect(checked.said).toContain("one file");
    });

    test.each([
        [
            "a request",
            (html: string) =>
                html.replace("console.log(", 'fetch("x");console.log('),
        ],
        [
            "a socket",
            (html: string) =>
                html.replace("console.log(", 'new WebSocket("x");console.log('),
        ],
        [
            "leaving the page",
            (html: string) =>
                html.replace("console.log(", 'location.href="x";console.log('),
        ],
        [
            "more code",
            (html: string) =>
                html.replace("console.log(", 'import("x");console.log('),
        ],
        [
            "a changed script",
            (html: string) => html.replace("fetch document", "fetch documents"),
        ],
        [
            "a changed style",
            (html: string) =>
                html.replace("color-scheme: dark", "color-scheme: light"),
        ],
        [
            "a second script",
            (html: string) =>
                html.replace("</body>", "<script>1</script></body>"),
        ],
        [
            "a picture",
            (html: string) =>
                html.replace("<footer>", '<img src="x" /><footer>'),
        ],
        [
            "a link",
            (html: string) =>
                html.replace("<footer>", '<a href="x">x</a><footer>'),
        ],
        [
            "a handler in a tag",
            (html: string) =>
                html.replace(
                    '<main id="rescue">',
                    '<main id="rescue" onclick="x()">',
                ),
        ],
        [
            "a style that loads",
            (html: string) =>
                html.replace(":root {", "body{background:url(x)} :root {"),
        ],
        [
            "no policy",
            (html: string) =>
                html.replace(
                    'http-equiv="Content-Security-Policy"',
                    'http-equiv="X"',
                ),
        ],
    ])("refuses a page with %s", (_, change) => {
        const changed = change(built);
        expect(changed).not.toEqual(built);
        const file = path.join(folder, "changed.html");
        fs.writeFileSync(file, changed);

        const checked = run("--check", file);
        expect(checked.code).toEqual(1);
        expect(checked.said).toContain("NOT a rescue page that stands alone");
    });

    test.each([
        [
            "two scripts",
            {
                "rescue.html": page,
                "assets/rescue-1a2b3c.js": program,
                "assets/chunk.js": "1",
            },
        ],
        [
            "a stylesheet",
            {
                "rescue.html": page,
                "assets/rescue-1a2b3c.js": program,
                "assets/rescue.css": "a{}",
            },
        ],
        ["no script", { "rescue.html": page }],
    ])("refuses a build with %s, and writes nothing", (name, files) => {
        const target = path.join(folder, `${name}.html`);
        const done = run("--from", makeBuild(name, files), target);
        expect(done.code).toEqual(1);
        expect(done.said).toContain("was not built");
        expect(fs.existsSync(target)).toEqual(false);
    });

    test("refuses a build whose script asks the network, and writes nothing", () => {
        const target = path.join(folder, "asks.html");
        const done = run(
            "--from",
            makeBuild("asks", {
                "rescue.html": page,
                "assets/rescue-1a2b3c.js": 'fetch("https://example.invalid");',
            }),
            target,
        );
        expect(done.code).toEqual(1);
        expect(done.said).toContain("the script holds fetch");
        expect(fs.existsSync(target)).toEqual(false);
    });
});
