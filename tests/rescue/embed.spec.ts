import { describe, expect, test } from "vitest";

import { embeddedRescuePage } from "../../src/rescue/embed";
import { fs, path, root } from "./node";

// B5 stage 2b (D68): the rescue page's form, as the swap page shows it

const page = fs.readFileSync(path.join(root, "rescue.html"), "utf8");

describe("embeddedRescuePage (D68)", () => {
    const embedded = embeddedRescuePage(page);

    test("takes the style and the form, and nothing else of the file", () => {
        expect(embedded.startsWith("<style>")).toEqual(true);
        expect(embedded).toContain('<main id="rescue">');
        expect(embedded.trimEnd().endsWith("</main>")).toEqual(true);
        expect(embedded).not.toMatch(/<script|<meta|<html|<body|<head/);
        expect(embedded).not.toContain("__RESCUE_POLICY__");
    });

    test("says for the host what the file says for its page", () => {
        expect(embedded).not.toMatch(/:root\s*\{/);
        expect(embedded).not.toMatch(/(^|\s)body\s*\{/);
        expect(embedded).toMatch(/:host \{\s*color-scheme: light;/);
        expect(embedded).toContain(
            ":host { display: block; text-align: left; }",
        );
        // The colours the rest of the style is written with
        expect(embedded).toMatch(/:host \{[^}]*--accent: #c47835;/);
    });

    test("refuses a file that is not the rescue page", () => {
        expect(() => embeddedRescuePage("<p>nothing</p>")).toThrow(
            "the rescue page has no style",
        );
    });
});
