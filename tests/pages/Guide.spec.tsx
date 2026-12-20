import { render, screen } from "@solidjs/testing-library";

import i18n from "../../src/i18n/i18n";
import Guide, { guideSections } from "../../src/pages/Guide";
import { contextWrapper } from "../helper";

// The guide for the January testers (D77)

describe("Guide", () => {
    test("shows every section with its title", async () => {
        render(() => <Guide />, { wrapper: contextWrapper });

        const guide = await screen.findByTestId("guide");
        expect(guide.querySelectorAll("section").length).toEqual(
            guideSections.length,
        );
        for (const section of guideSections) {
            expect(guide.textContent).toContain(
                i18n.en[section.title as keyof typeof i18n.en],
            );
        }
    });

    test("says the things a tester must not miss", () => {
        const text = guideSections
            .flatMap((section) => section.paragraphs)
            .map((key) => {
                const words: unknown = i18n.en[key as keyof typeof i18n.en];
                return typeof words === "string" ? words : "";
            })
            .join(" ");

        expect(text).toContain("has not been audited");
        expect(text).toContain("Keep this page open");
        expect(text).toContain("Do not send anyone your rescue key");
        expect(text).toContain("two and a half to three days");
        // The SHA-256 chain's coin is never called Bitcoin
        expect(text).not.toMatch(/Bitcoin \(SHA-256\)/);
    });

    test("links to the check of Spamcoin and to Rescue", async () => {
        render(() => <Guide />, { wrapper: contextWrapper });

        const guide = await screen.findByTestId("guide");
        const links = Array.from(guide.querySelectorAll("a")).map((a) =>
            a.getAttribute("href"),
        );
        expect(links).toContain("/check-coins");
        expect(links).toContain("/rescue");
    });
});
