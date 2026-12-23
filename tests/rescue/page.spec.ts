import { hex } from "@scure/base";
import { Transaction } from "@scure/btc-signer";
import { beforeEach, describe, expect, test } from "vitest";

import { buildRefund } from "../../src/rescue/core";
import { embeddedRescuePage } from "../../src/rescue/embed";
import {
    type OnlineHelp,
    explainRefusal,
    fewBlocks,
    mount,
    startingFee,
    stepCount,
    tooFewBlocks,
} from "../../src/rescue/page";
import {
    claimTimeout,
    destination,
    lockupTransaction,
    makeSwap,
    otherMnemonic,
    refundTimeout,
    testMnemonic,
} from "./fixture";
import { fs, path, root } from "./node";

// The offline rescue page as a person meets it: the page's own markup, from
// rescue.html, with the page's program mounted on it. A form in six steps,
// one on screen at a time.

const pageHtml = fs.readFileSync(path.join(root, "rescue.html"), "utf8");
const markup = /<main[\s\S]*<\/main>/.exec(pageHtml)![0];

// Where the form is: the page itself, or a shadow root inside the swap page
let scope: Document | ShadowRoot = document;

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
    scope.getElementById(id) as T;

const type = (id: string, value: string) => {
    const field = el<HTMLInputElement>(id);
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
};

const choose = (id: string) => {
    for (const radio of scope.querySelectorAll<HTMLInputElement>(
        'input[type="radio"]',
    )) {
        radio.checked = false;
    }
    const radio = el<HTMLInputElement>(id);
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
};

const press = (id: string) => el<HTMLButtonElement>(id).click();

const off = (id: string) => el<HTMLButtonElement>(id).disabled;

const status = (id: string) => ({
    text: el(id).textContent ?? "",
    state: el(id).dataset.state ?? "",
});

/** The step on screen: exactly one is */
const shown = () => {
    const open = Array.from({ length: stepCount }, (_, i) => i + 1).filter(
        (n) => !el(`step-${n}`).hidden,
    );
    expect(open.length).toEqual(1);
    return open[0];
};

/** The steps the row across the top lets one go to */
const reachable = () =>
    Array.from({ length: stepCount }, (_, i) => i + 1).filter(
        (n) => !off(`go-${n}`),
    );

const give = async (id: string, name: string, text: string) => {
    const input = el<HTMLInputElement>(id);
    Object.defineProperty(input, "files", {
        configurable: true,
        value: [{ name, text: () => Promise.resolve(text) }],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
};

const swap = makeSwap("BTC", "SHA256");
const fileText = JSON.stringify(swap.file, null, 2);
const refundLockup = lockupTransaction(
    swap.file.refundDetails.lockupAddress,
    18_000_000,
);
const claimLockup = lockupTransaction(
    swap.file.claimDetails.lockupAddress,
    49_535,
);

const parse = (transactionHex: string) =>
    Transaction.fromRaw(hex.decode(transactionHex), {
        allowUnknownOutputs: true,
        allowUnknownInputs: true,
    });

/** Steps 1 and 2 done, standing on step 3 */
const toChoice = () => {
    type("key", testMnemonic);
    press("next-1");
    type("swap", fileText);
    press("next-2");
};

/** A refund filled in up to step 5 */
const toRefundAddress = () => {
    toChoice();
    choose("do-refund");
    press("next-3");
    type("lockup", refundLockup.hex);
    press("next-4");
    type("address", destination);
    type("fee", "3");
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("offline rescue page (B5 stage 2, D68)", () => {
    beforeEach(() => {
        scope = document;
        document.body.innerHTML = markup;
        mount(document, "abc1234");
    });

    test("starts on the first step, and says which build it is", () => {
        expect(el("not-started").hidden).toEqual(true);
        expect(el("build-id").textContent).toEqual("abc1234");
        expect(shown()).toEqual(1);
        expect(reachable()).toEqual([1]);
        expect(off("next-1")).toEqual(true);
        expect(el("go-1").dataset.state).toEqual("now");
        expect(el("intro").hidden).toEqual(false);
    });

    test("the markup loads nothing and has every part the program asks for", () => {
        expect(markup).not.toMatch(/\s(src|href|action)\s*=/);
        // mount() throws on a missing part; reaching here means none is
        expect(document.querySelectorAll("section.step").length).toEqual(
            stepCount,
        );
    });

    describe("step 1, the rescue key", () => {
        test("opens the next step only for a real rescue key", () => {
            type("key", "abandon abandon about");
            expect(status("key-status")).toEqual({
                text: "A rescue key has 12 words; this has 3.",
                state: "bad",
            });
            expect(off("next-1")).toEqual(true);
            expect(reachable()).toEqual([1]);

            type("key", testMnemonic);
            expect(status("key-status").state).toEqual("good");
            expect(off("next-1")).toEqual(false);
            expect(reachable()).toEqual([1, 2]);

            press("next-1");
            expect(shown()).toEqual(2);
            // The introduction makes room for the step
            expect(el("intro").hidden).toEqual(true);
            expect(el("go-1").dataset.state).toEqual("done");
            expect(el("go-2").dataset.state).toEqual("now");
        });

        test("hides typed words unless asked to show them", () => {
            const field = el<HTMLInputElement>("key");
            expect(field.type).toEqual("password");

            el<HTMLInputElement>("key-show").checked = true;
            el("key-show").dispatchEvent(new Event("change"));
            expect(field.type).toEqual("text");

            el<HTMLInputElement>("key-show").checked = false;
            el("key-show").dispatchEvent(new Event("change"));
            expect(field.type).toEqual("password");
        });

        test("never puts the words of a key file on the page", async () => {
            await give(
                "key-file",
                "swapsha-rescue-key.json",
                JSON.stringify({ mnemonic: testMnemonic }),
            );

            expect(status("key-status")).toEqual({
                text: "Rescue key read from swapsha-rescue-key.json. Its words are not shown.",
                state: "good",
            });
            expect(off("next-1")).toEqual(false);

            // Not in any field, not anywhere in the page, on any step
            const everything = () =>
                [
                    document.body.innerHTML,
                    ...Array.from(
                        document.querySelectorAll<HTMLInputElement>(
                            "input, textarea",
                        ),
                    ).map((field) => field.value),
                ].join("\n");
            expect(everything()).not.toContain("abandon");
            expect(el<HTMLInputElement>("key").value).toEqual("");

            el<HTMLInputElement>("key-show").checked = true;
            el("key-show").dispatchEvent(new Event("change"));
            expect(everything()).not.toContain("abandon");

            press("next-1");
            type("swap", fileText);
            expect(status("pair-status").state).toEqual("good");
            expect(everything()).not.toContain("abandon");
        });

        test("typing takes the place of a key file", async () => {
            await give(
                "key-file",
                "swapsha-rescue-key.json",
                JSON.stringify({ mnemonic: testMnemonic }),
            );
            type("key", "abandon abandon about");
            expect(status("key-status").state).toEqual("bad");
            expect(off("next-1")).toEqual(true);
        });
    });

    describe("step 2, the swap's rescue file", () => {
        beforeEach(() => {
            type("key", testMnemonic);
            press("next-1");
        });

        test("shows what the file says, and opens step 3", () => {
            type("swap", "{}");
            expect(status("swap-status").state).toEqual("bad");
            expect(el("swap-summary").hidden).toEqual(true);
            expect(off("next-2")).toEqual(true);

            type("swap", fileText);
            expect(status("swap-status")).toEqual({
                text: "This is the rescue file of swap fixtureSwap1.",
                state: "good",
            });
            expect(el("swap-summary").hidden).toEqual(false);
            expect(el("sum-id").textContent).toEqual("fixtureSwap1 (mainnet)");
            expect(el("sum-made").textContent).toMatch(
                /^20\d\d-\d\d-\d\d \d\d:\d\d UTC$/,
            );
            expect(el("sum-refund").textContent).toEqual(
                `18,000,000 sats on Bitcoin (BLAKE2b), at ${swap.file.refundDetails.lockupAddress}, time limit block 951,200`,
            );
            expect(el("sum-claim").textContent).toEqual(
                `49,535 Spamsuits on Spamcoin (SHA-256), at ${swap.file.claimDetails.lockupAddress}, time limit block 950,400`,
            );
            expect(status("pair-status")).toEqual({
                text: "This rescue key made this swap.",
                state: "good",
            });

            press("next-2");
            expect(shown()).toEqual(3);
        });

        test("reads the file from a chosen file", async () => {
            await give("swap-file", "swapsha-swap-x.json", fileText);
            expect(status("pair-status").state).toEqual("good");
            expect(off("next-2")).toEqual(false);
        });

        test("stops at a swap another key made", () => {
            press("back-2");
            type("key", otherMnemonic);
            press("next-1");
            type("swap", fileText);

            expect(status("pair-status").state).toEqual("bad");
            expect(status("pair-status").text).toContain("does not belong");
            expect(off("next-2")).toEqual(true);
            expect(reachable()).toEqual([1, 2]);
        });
    });

    describe("step 3, what to do", () => {
        beforeEach(toChoice);

        test("lists taking the provider's coins first, and says how to tell", () => {
            const radios = Array.from(
                document.querySelectorAll<HTMLInputElement>(
                    'input[type="radio"]',
                ),
            ).map((radio) => radio.id);
            expect(radios).toEqual(["do-claim", "do-refund"]);
            expect(
                (el("step-3").textContent ?? "").replace(/\s+/g, " "),
            ).toContain("did the provider lock its coins for this swap?");
            expect(el("claim-text").textContent).toContain(
                `well before block ${claimTimeout.toLocaleString("en-US")}`,
            );
            expect(el("refund-text").textContent).toContain(
                `cannot be sent before block ${refundTimeout.toLocaleString("en-US")}`,
            );
        });

        test("opens step 4 only once one is chosen", () => {
            expect(off("next-3")).toEqual(true);
            choose("do-refund");
            expect(off("next-3")).toEqual(false);
            press("next-3");
            expect(shown()).toEqual(4);
            expect(el("so-far").textContent).toEqual(
                "Swap fixtureSwap1 \u00b7 Take my payment back, on Bitcoin (BLAKE2b)",
            );
        });
    });

    describe("a refund, to the end", () => {
        test("names the transaction to find and where to look", () => {
            toChoice();
            choose("do-refund");
            press("next-3");
            expect(el("lockup-hint").textContent).toEqual(
                "Find the transaction that paid this address on the Bitcoin (BLAKE2b) chain (a block explorer for it: mempool.guide):",
            );
            expect(el("lockup-address").textContent).toEqual(
                swap.file.refundDetails.lockupAddress,
            );
            expect(off("next-4")).toEqual(true);

            // The other leg's transaction is not it
            type("lockup", claimLockup.hex);
            expect(status("lockup-status").state).toEqual("bad");
            expect(off("next-4")).toEqual(true);

            type("lockup", refundLockup.hex);
            expect(status("lockup-status")).toEqual({
                text: `Found the lockup: output 1 of transaction ${refundLockup.id}, holding 18,000,000 sats.`,
                state: "good",
            });
            expect(off("next-4")).toEqual(false);
        });

        test("builds it and says loudly when it may be sent", () => {
            toRefundAddress();
            expect(shown()).toEqual(5);
            expect(el("address-label").textContent).toEqual(
                "An address of your own wallet on the Bitcoin (BLAKE2b) chain",
            );
            expect(el("address-chain").textContent).toContain(
                "has to come from your Bitcoin (BLAKE2b) wallet",
            );
            expect(reachable()).toEqual([1, 2, 3, 4, 5]);

            press("build");
            expect(shown()).toEqual(6);
            expect(reachable()).toEqual([1, 2, 3, 4, 5, 6]);
            expect(el("timing").textContent).toEqual(
                "Do not send this before block 951,200 of the Bitcoin (BLAKE2b) chain. Look up that chain's current block first.",
            );

            const built = parse(el<HTMLTextAreaElement>("tx").value);
            const direct = buildRefund({
                mnemonic: testMnemonic,
                file: swap.file,
                lockupTxHex: refundLockup.hex,
                address: destination,
                feePerVbyte: 3,
            });
            expect(built.id).toEqual(direct.transactionId);
            expect(built.lockTime).toEqual(refundTimeout);

            expect(el("res-chain").textContent).toEqual("Bitcoin (BLAKE2b)");
            expect(el("res-in").textContent).toEqual("18,000,000 sats");
            expect(el("res-fee").textContent).toEqual(
                `${direct.fee.toLocaleString("en-US")} sats`,
            );
            expect(el("res-out").textContent).toEqual(
                `${direct.amountOut.toLocaleString("en-US")} sats at ${destination}`,
            );
            expect(el("res-id").textContent).toEqual(built.id);
            expect(el("send-text").textContent).toContain(
                'Sent before block 951,200 it is turned down as "non-final"',
            );
            expect(el("send-text").textContent).toContain(
                "for example mempool.guide",
            );
        });

        test("says when the lockup holds another amount than the swap expected", () => {
            const short = lockupTransaction(
                swap.file.refundDetails.lockupAddress,
                17_000_000,
            );
            toChoice();
            choose("do-refund");
            press("next-3");
            type("lockup", short.hex);
            expect(status("lockup-status").text).toContain(
                "holding 17,000,000 sats. The swap expected 18,000,000 sats; the transaction will send what the lockup holds.",
            );
        });

        test.each([
            ["fee", "0"],
            ["fee", "1001"],
            ["fee", ""],
            ["address", "  "],
        ])("keeps the build button off while %s is %j", (id, value) => {
            toRefundAddress();
            expect(off("build")).toEqual(false);
            type(id, value);
            expect(off("build")).toEqual(true);
            expect(shown()).toEqual(5);
        });

        test("makes no transaction for an address it cannot pay", () => {
            toRefundAddress();
            type("address", "not an address");
            press("build");

            expect(shown()).toEqual(5);
            expect(status("build-status").state).toEqual("bad");
            expect(status("build-status").text).toMatch(
                /is not an address this page can pay on mainnet.* No transaction was made\.$/,
            );
            expect(el<HTMLTextAreaElement>("tx").value).toEqual("");
            expect(off("go-6")).toEqual(true);
        });
    });

    describe("a claim, to the end", () => {
        test("fills in the swap's payout address, builds, and says to send now", () => {
            toChoice();
            choose("do-claim");
            press("next-3");
            expect(el("lockup-hint").textContent).toContain(
                "on the Spamcoin (SHA-256) chain (a block explorer for it: mempool.space)",
            );
            type("lockup", claimLockup.hex);
            press("next-4");

            expect(el<HTMLInputElement>("address").value).toEqual(
                swap.file.claimAddress,
            );
            expect(el("address-hint").textContent).toContain(
                "Filled in from the swap's rescue file",
            );
            expect(el("address-label").textContent).toContain(
                "Spamcoin (SHA-256)",
            );

            // M4: offline, a claim needs the chain's height from the person
            expect(el("height-row").hidden).toEqual(false);
            press("build");
            expect(shown()).toEqual(5);
            expect(status("build-status")).toEqual({
                text: "Enter the chain's block height right now, from a block explorer. No transaction was made.",
                state: "bad",
            });

            type("height", String(claimTimeout - 2));
            press("build");
            expect(shown()).toEqual(5);
            expect(status("build-status").text).toEqual(
                "Only 2 blocks are left before block 950,400: too few for a claim to confirm in time. Take your payment back with a refund once its own time limit has passed. No transaction was made.",
            );

            type("height", String(claimTimeout));
            press("build");
            expect(shown()).toEqual(5);
            expect(status("build-status").text).toContain(
                "Block 950,400 has passed, so the provider can take its lockup back. A claim is no longer built.",
            );

            type("height", String(claimTimeout - tooFewBlocks));
            press("build");
            expect(shown()).toEqual(6);
            const built = parse(el<HTMLTextAreaElement>("tx").value);
            expect(hex.encode(built.getInput(0).txid!)).toEqual(claimLockup.id);
            expect(built.getInput(0).finalScriptWitness!.length).toEqual(4);
            expect(el("res-chain").textContent).toEqual("Spamcoin (SHA-256)");
            expect(el("timing").textContent).toEqual(
                "Send this now, and only while the Spamcoin (SHA-256) chain is still well below block 950,400.",
            );
            expect(el("send-text").textContent).toContain(
                "Once block 950,400 has passed, do not send it at all.",
            );
        });
    });

    describe("going back and changing something", () => {
        test("never carries an address typed for one choice over to the other", () => {
            // What happened on the first real use: an address of the chain
            // paid on, typed for a refund, then the choice changed to a claim
            toRefundAddress();
            expect(el<HTMLInputElement>("address").value).toEqual(destination);

            press("go-3");
            expect(shown()).toEqual(3);
            choose("do-claim");
            expect(el<HTMLInputElement>("address").value).toEqual(
                swap.file.claimAddress,
            );
            // The refund's lockup is not the claim's: step 4 is asked again
            expect(reachable()).toEqual([1, 2, 3, 4]);

            choose("do-refund");
            expect(el<HTMLInputElement>("address").value).toEqual("");
            expect(el("address-hint").textContent).toEqual("");
        });

        test("withdraws the transaction as soon as a field changes", () => {
            toRefundAddress();
            press("build");
            expect(el<HTMLTextAreaElement>("tx").value).not.toEqual("");

            press("back-6");
            expect(shown()).toEqual(5);
            // Still there to go forward to, until something changes
            expect(off("go-6")).toEqual(false);

            type("fee", "4");
            expect(el<HTMLTextAreaElement>("tx").value).toEqual("");
            expect(off("go-6")).toEqual(true);
            expect(status("build-status").text).toEqual("");
        });

        test("closes the later steps when an earlier one no longer holds", () => {
            toRefundAddress();
            press("go-2");
            expect(shown()).toEqual(2);
            type("swap", "{}");

            expect(reachable()).toEqual([1, 2]);
            expect(off("next-2")).toEqual(true);

            type("swap", fileText);
            expect(reachable()).toEqual([1, 2, 3, 4, 5]);
        });

        test("does not let a step be skipped", () => {
            type("key", testMnemonic);
            press("go-4");
            expect(shown()).toEqual(1);
            press("next-1");
            press("next-2");
            expect(shown()).toEqual(2);
        });
    });

    test("copies the address to look up", async () => {
        const copied: string[] = [];
        Object.defineProperty(window.navigator, "clipboard", {
            configurable: true,
            value: {
                writeText: (text: string) => {
                    copied.push(text);
                    return Promise.resolve();
                },
            },
        });

        toChoice();
        choose("do-claim");
        press("next-3");
        press("copy-address");
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(copied).toEqual([swap.file.claimDetails.lockupAddress]);
        expect(status("copy-address-status").state).toEqual("good");
    });

    test("copies the transaction", async () => {
        const copied: string[] = [];
        Object.defineProperty(window.navigator, "clipboard", {
            configurable: true,
            value: {
                writeText: (text: string) => {
                    copied.push(text);
                    return Promise.resolve();
                },
            },
        });

        toRefundAddress();
        press("build");
        press("copy");
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(copied).toEqual([el<HTMLTextAreaElement>("tx").value]);
        expect(status("copy-status")).toEqual({
            text: "Copied.",
            state: "good",
        });
    });

    test("starts over and clears everything on request", () => {
        toRefundAddress();
        el<HTMLInputElement>("key-show").checked = true;
        el("key-show").dispatchEvent(new Event("change"));
        press("build");
        press("forget");

        expect(shown()).toEqual(1);
        expect(reachable()).toEqual([1]);
        for (const id of ["key", "swap", "lockup", "address", "tx"]) {
            expect(el<HTMLInputElement>(id).value).toEqual("");
        }
        expect(el<HTMLInputElement>("key").type).toEqual("password");
        expect(el<HTMLInputElement>("fee").value).toEqual("2");
        expect(el<HTMLInputElement>("do-refund").checked).toEqual(false);
        expect(el("swap-summary").hidden).toEqual(true);
        expect(status("key-status").text).toEqual("");
        expect(el("so-far").textContent).toEqual("");
    });
});

// B5 stage 2b: the same form inside the swap page, in a shadow root, with
// the install's own nodes at hand (stand-ins here)
describe("the rescue form inside the swap page (B5 stage 2b, D68)", () => {
    const sentId = "ef".repeat(32);

    const openForm = (over: Partial<OnlineHelp> = {}) => {
        const calls: string[] = [];
        const help: OnlineHelp = {
            ownKey: () => testMnemonic,
            findLockup: (asset, address) => {
                calls.push(`find ${asset} ${address}`);
                return Promise.resolve(
                    address === swap.file.refundDetails.lockupAddress
                        ? refundLockup.hex
                        : claimLockup.hex,
                );
            },
            height: (asset) => {
                calls.push(`height ${asset}`);
                return Promise.resolve(refundTimeout - 100);
            },
            feeRate: () => Promise.resolve(4.2),
            send: (asset) => {
                calls.push(`send ${asset}`);
                return Promise.resolve(sentId);
            },
            ...over,
        };

        document.body.innerHTML = "";
        const host = document.createElement("div");
        document.body.append(host);
        const shadow = host.attachShadow({ mode: "open" });
        shadow.innerHTML = embeddedRescuePage(pageHtml);
        mount(shadow, "abc1234", help);
        scope = shadow;
        return { calls, shadow };
    };

    /** Up to the built transaction, everything taken from the nodes */
    const toResult = async (leg: "refund" | "claim") => {
        press("own-key");
        press("next-1");
        type("swap", fileText);
        press("next-2");
        choose(`do-${leg}`);
        await settle();
        press("next-3");
        press("find-lockup");
        await settle();
        press("next-4");
        if (leg === "refund") {
            type("address", destination);
        }
        press("build");
        await settle();
    };

    test("the offline file shows nothing of the nodes", () => {
        scope = document;
        document.body.innerHTML = markup;
        mount(document, "abc1234");

        for (const id of ["find-row", "send-row", "own-key-row"]) {
            expect(el(id).hidden).toEqual(true);
        }
        expect(el("intro-online").hidden).toEqual(true);
        expect(el("send-text").hidden).toEqual(false);
        expect(
            document.querySelector<HTMLElement>(".masthead[data-offline]")
                ?.hidden,
        ).toEqual(false);
    });

    test("stands in a shadow root, with its own introduction and without the logo", () => {
        const { shadow } = openForm();

        expect(shown()).toEqual(1);
        expect(el("intro").hidden).toEqual(true);
        expect(el("intro-online").hidden).toEqual(false);
        expect(
            shadow.querySelector<HTMLElement>(".masthead[data-offline]")
                ?.hidden,
        ).toEqual(true);
        expect(
            shadow.querySelector<HTMLElement>(".masthead[data-online]")?.hidden,
        ).toEqual(false);
        expect(el("send-text").hidden).toEqual(true);
        // Nothing of it is in the swap page's own document
        expect(document.getElementById("step-1")).toBeNull();
    });

    test("takes the rescue key this browser holds, without showing it", () => {
        const { shadow } = openForm();
        expect(el("own-key-row").hidden).toEqual(false);

        press("own-key");
        expect(status("key-status")).toEqual({
            text: "Using the rescue key this browser holds. Its words are not shown.",
            state: "good",
        });
        expect(off("next-1")).toEqual(false);
        expect(shadow.innerHTML).not.toContain("abandon");
        expect(el<HTMLInputElement>("key").value).toEqual("");
    });

    test("offers no browser key where the browser holds none", () => {
        openForm({ ownKey: () => undefined });
        expect(el("own-key-row").hidden).toEqual(true);
    });

    test("finds the lockup on the node and fills it in", async () => {
        const { calls } = openForm();
        press("own-key");
        press("next-1");
        type("swap", fileText);
        press("next-2");
        choose("do-refund");
        press("next-3");
        expect(el("find-row").hidden).toEqual(false);
        expect(off("next-4")).toEqual(true);

        press("find-lockup");
        expect(off("find-lockup")).toEqual(true);
        await settle();

        expect(calls).toContain(
            `find BTC ${swap.file.refundDetails.lockupAddress}`,
        );
        expect(el<HTMLTextAreaElement>("lockup").value).toEqual(
            refundLockup.hex,
        );
        expect(status("lockup-status").state).toEqual("good");
        expect(status("find-status")).toEqual({
            text: "Found on your node.",
            state: "good",
        });
        expect(off("find-lockup")).toEqual(false);
        expect(off("next-4")).toEqual(false);
    });

    test("says what the node says when it finds nothing", async () => {
        openForm({
            findLockup: () =>
                Promise.reject(
                    new Error(
                        "Your Bitcoin (BLAKE2b) node sees no unspent coins at that address.",
                    ),
                ),
        });
        press("own-key");
        press("next-1");
        type("swap", fileText);
        press("next-2");
        choose("do-refund");
        press("next-3");
        press("find-lockup");
        await settle();

        expect(status("find-status")).toEqual({
            text: "Your Bitcoin (BLAKE2b) node sees no unspent coins at that address.",
            state: "bad",
        });
        expect(off("next-4")).toEqual(true);
        expect(off("find-lockup")).toEqual(false);
    });

    test("suggests the node's fee rate, and keeps a rate the person typed", async () => {
        openForm();
        press("own-key");
        press("next-1");
        type("swap", fileText);
        press("next-2");
        choose("do-refund");
        await settle();
        expect(el<HTMLInputElement>("fee").value).toEqual("5");

        type("fee", "9");
        choose("do-claim");
        await settle();
        expect(el<HTMLInputElement>("fee").value).toEqual("9");
    });

    test("holds a refund back until the chain has reached its block, then sends it", async () => {
        let height = refundTimeout - 100;
        const { calls } = openForm({
            height: () => Promise.resolve(height),
        });
        await toResult("refund");

        expect(shown()).toEqual(6);
        expect(status("height-status")).toEqual({
            text: "Your Bitcoin (BLAKE2b) node is at block 951,100. The refund can be sent from block 951,200 on: 100 blocks to go.",
            state: "bad",
        });
        expect(off("send")).toEqual(true);

        height = refundTimeout;
        press("check-height");
        await settle();
        expect(status("height-status")).toEqual({
            text: "Your Bitcoin (BLAKE2b) node is at block 951,200. Block 951,200 is reached: the refund can be sent.",
            state: "good",
        });
        expect(off("send")).toEqual(false);

        press("send");
        await settle();
        expect(calls).toContain("send BTC");
        expect(status("send-status")).toEqual({
            text: `Sent. Your node took it and passes it on. Transaction id: ${sentId}. Do not send another for these coins unless this one is slow and you raise the fee.`,
            state: "good",
        });
        // Once is enough
        expect(off("send")).toEqual(true);
        press("check-height");
        await settle();
        expect(off("send")).toEqual(true);
    });

    test("sends a claim only while the chain is below the provider's block", async () => {
        openForm({ height: () => Promise.resolve(claimTimeout - 40) });
        await toResult("claim");
        expect(status("height-status")).toEqual({
            text: "Your Spamcoin (SHA-256) node is at block 950,360. 40 blocks are left before block 950,400: send the claim now.",
            state: "good",
        });
        expect(off("send")).toEqual(false);

        openForm({ height: () => Promise.resolve(claimTimeout) });
        await toResult("claim");
        expect(status("height-status")).toEqual({
            text: "Your Spamcoin (SHA-256) node is at block 950,400. Block 950,400 has passed: do not send this claim.",
            state: "bad",
        });
        expect(off("send")).toEqual(true);
    });

    test("gives the node's own reason when it turns the transaction down", async () => {
        openForm({
            height: () => Promise.resolve(refundTimeout + 5),
            send: () => Promise.reject(new Error("non-final")),
        });
        await toResult("refund");
        press("send");
        await settle();

        expect(status("send-status")).toEqual({
            text: "The chain has not reached the block this transaction needs. Nothing is lost: check the block height and send it again later. (Your node said: non-final)",
            state: "bad",
        });
        expect(off("send")).toEqual(false);
    });

    test("says so when the node cannot give its height, and sends nothing", async () => {
        const { calls } = openForm({
            height: () =>
                Promise.reject(
                    new Error("Your BTC (BLAKE2b) node is not in sync."),
                ),
        });
        await toResult("refund");

        expect(status("height-status")).toEqual({
            text: "Your BTC (BLAKE2b) node is not in sync.",
            state: "bad",
        });
        expect(off("send")).toEqual(true);
        press("send");
        await settle();
        expect(calls).not.toContain("send BTC");
    });

    // What the first claim made with the form showed (Dec 16, XeIL7UIWbR2C)
    describe("a claim against a near limit", () => {
        test("says so when few blocks are left, and still lets it be sent", async () => {
            openForm({
                height: () => Promise.resolve(claimTimeout - fewBlocks),
            });
            await toResult("claim");

            expect(status("height-status")).toEqual({
                text: "Your Spamcoin (SHA-256) node is at block 950,394. Only 6 blocks are left before block 950,400. Send the claim now, with a fee rate that gets it into the next block; if it would not make it, do not send it.",
                state: "warn",
            });
            expect(off("send")).toEqual(false);
        });

        // M4: the form does not send a claim that cannot make it
        test("with too few blocks left it does not offer to send, and says why", async () => {
            openForm({
                height: () =>
                    Promise.resolve(claimTimeout - (tooFewBlocks - 1)),
            });
            await toResult("claim");

            expect(status("height-status")).toEqual({
                text: "Your Spamcoin (SHA-256) node is at block 950,397. Only 3 blocks are left before block 950,400: too few for a claim to confirm in time, so it is not sent from here. Do not send it elsewhere either. Once the swap's own time limit has passed, take your payment back with a refund.",
                state: "bad",
            });
            expect(off("send")).toEqual(true);
        });

        test("with the nodes at hand it does not ask for the height", async () => {
            openForm({ height: () => Promise.resolve(claimTimeout - 40) });
            await toResult("claim");
            expect(el("height-row").hidden).toEqual(true);
        });

        test("tells at the choice how near the provider's block can be", () => {
            openForm();
            press("own-key");
            press("next-1");
            type("swap", fileText);
            expect(el("claim-text").textContent).toContain(
                "as little as two hours after the swap was made",
            );
        });

        test("starts a claim at a faster fee rate than a refund", async () => {
            expect(startingFee("refund")).toEqual(2);
            expect(startingFee("claim")).toEqual(5);
            expect(startingFee("refund", 1)).toEqual(2);
            expect(startingFee("claim", 1)).toEqual(5);
            expect(startingFee("refund", 4.2)).toEqual(5);
            expect(startingFee("claim", 4.2)).toEqual(10);
            expect(startingFee("claim", 5_000)).toEqual(1_000);

            // The node gave 1 sat/vB on the day; the form no longer takes it
            openForm({ feeRate: () => Promise.resolve(1) });
            press("own-key");
            press("next-1");
            type("swap", fileText);
            press("next-2");
            choose("do-claim");
            await settle();
            expect(el<HTMLInputElement>("fee").value).toEqual("5");
            choose("do-refund");
            await settle();
            expect(el<HTMLInputElement>("fee").value).toEqual("2");
        });

        test("without the nodes, a claim still starts higher", () => {
            scope = document;
            document.body.innerHTML = markup;
            mount(document, "abc1234");
            toChoice();
            choose("do-claim");
            expect(el<HTMLInputElement>("fee").value).toEqual("5");
        });
    });

    describe("after a transaction was sent", () => {
        const toSent = async () => {
            openForm({ height: () => Promise.resolve(claimTimeout - 40) });
            await toResult("claim");
            press("send");
            await settle();
        };

        test("does not offer the same coins again for no more fee", async () => {
            await toSent();
            const first = el("res-fee").textContent;

            // Back, a lower rate, built again
            press("back-6");
            type("fee", "1");
            press("build");
            await settle();

            expect(el("res-fee").textContent).not.toEqual(first);
            expect(off("send")).toEqual(true);
            expect(status("send-status").state).toEqual("bad");
            expect(status("send-status").text).toContain(
                `You already sent a transaction for these coins, with a fee of ${first}`,
            );
            expect(status("send-status").text).toContain(
                "go back to step 5 and set a higher fee rate",
            );
        });

        test("offers a higher fee as a raise, and says what it replaces", async () => {
            await toSent();
            const first = el("res-fee").textContent;

            press("back-6");
            type("fee", "40");
            press("build");
            await settle();

            expect(off("send")).toEqual(false);
            expect(el("send").textContent).toEqual("Send it to raise the fee");
            expect(status("send-status").text).toEqual(
                `You already sent a transaction for these coins, with a fee of ${first}. Sending this one takes its place with a fee of ${el("res-fee").textContent}.`,
            );
        });

        test("forgets it when everything is cleared", async () => {
            await toSent();
            press("forget");
            await toResult("claim");

            expect(el("send").textContent).toEqual("Send it through my node");
            expect(off("send")).toEqual(false);
        });
    });

    test("puts a node's refusals into plain words, with the node's own after", () => {
        expect(
            explainRefusal(
                "insufficient fee, rejecting replacement b58a; less fees than conflicting txs; 0.00000141 < 0.00000222",
            ),
        ).toMatch(
            /^A transaction for these coins is already waiting at your node.*set a higher fee rate, build and send again\. \(Your node said: insufficient fee, rejecting replacement b58a/,
        );
        expect(explainRefusal("bad-txns-inputs-missingorspent")).toMatch(
            /^These coins are no longer there to take.*\(Your node said: bad-txns-inputs-missingorspent\)$/,
        );
        expect(explainRefusal("something else")).toEqual(
            "Your node did not take it: something else",
        );
    });

    test("says that a scan takes several minutes", async () => {
        openForm({ findLockup: () => new Promise(() => undefined) });
        press("own-key");
        press("next-1");
        type("swap", fileText);
        press("next-2");
        choose("do-refund");
        press("next-3");
        press("find-lockup");
        await settle();

        expect(status("find-status").text).toEqual(
            "Your Bitcoin (BLAKE2b) node is looking. This can take several minutes, up to a quarter of an hour...",
        );
    });
});
