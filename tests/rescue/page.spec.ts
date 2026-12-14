import { hex } from "@scure/base";
import { Transaction } from "@scure/btc-signer";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test } from "vitest";

import { buildRefund } from "../../src/rescue/core";
import { mount } from "../../src/rescue/page";
import {
    destination,
    lockupTransaction,
    makeSwap,
    otherMnemonic,
    refundTimeout,
    testMnemonic,
} from "./fixture";

// The offline rescue page as a person meets it: the page's own markup, from
// rescue.html, with the page's program mounted on it.

const markup = /<main[\s\S]*<\/main>/.exec(
    fs.readFileSync(path.join(process.cwd(), "rescue.html"), "utf8"),
)![0];

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as T;

const type = (id: string, value: string) => {
    const field = el<HTMLInputElement>(id);
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
};

const choose = (id: string) => {
    const radio = el<HTMLInputElement>(id);
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
};

const status = (id: string) => ({
    text: el(id).textContent ?? "",
    state: el(id).dataset.state ?? "",
});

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

const fillRefund = () => {
    type("key", testMnemonic);
    type("swap", fileText);
    choose("do-refund");
    type("lockup", refundLockup.hex);
    type("address", destination);
    type("fee", "3");
};

describe("offline rescue page (B5 stage 2, D68)", () => {
    beforeEach(() => {
        document.body.innerHTML = markup;
        mount(document, "abc1234");
    });

    test("starts, and says which build it is", () => {
        expect(el("not-started").hidden).toEqual(true);
        expect(el("build-id").textContent).toEqual("abc1234");
        expect(el<HTMLButtonElement>("build").disabled).toEqual(true);
        expect(el("result").hidden).toEqual(true);
        expect(el("swap-summary").hidden).toEqual(true);
    });

    test("the markup loads nothing and has every part the program asks for", () => {
        expect(markup).not.toMatch(/\s(src|href|action)\s*=/);
        // mount() throws on a missing part; reaching here means none is
        expect(document.querySelectorAll("textarea").length).toEqual(4);
    });

    test("checks the rescue key as it is typed", () => {
        type("key", "abandon abandon about");
        expect(status("key-status")).toEqual({
            text: "A rescue key has 12 words; this has 3.",
            state: "bad",
        });

        type("key", testMnemonic);
        expect(status("key-status").state).toEqual("good");
    });

    test("shows what the swap's rescue file says", () => {
        type("swap", "{}");
        expect(status("swap-status").state).toEqual("bad");
        expect(el("swap-summary").hidden).toEqual(true);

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
            `49,535 sats on Spamcoin (SHA-256), at ${swap.file.claimDetails.lockupAddress}, time limit block 950,400`,
        );
        expect(el("refund-text").textContent).toContain("from block 951,200");
        expect(el("claim-text").textContent).toContain(
            "well before block 950,400",
        );
    });

    test("says whether the key made the swap", () => {
        type("swap", fileText);
        expect(status("pair-status").text).toEqual("");

        type("key", otherMnemonic);
        expect(status("pair-status").state).toEqual("bad");
        expect(status("pair-status").text).toContain("does not belong");

        type("key", testMnemonic);
        expect(status("pair-status")).toEqual({
            text: "This rescue key made this swap.",
            state: "good",
        });
    });

    test("builds a refund and shows what it does", () => {
        fillRefund();

        expect(el("address-label").textContent).toEqual(
            "An address of your own wallet on the Bitcoin (BLAKE2b) chain",
        );
        expect(el("lockup-hint").textContent).toContain(
            swap.file.refundDetails.lockupAddress,
        );
        expect(status("lockup-status").state).toEqual("good");
        expect(status("lockup-status").text).toEqual(
            `Found the lockup: output 1 of transaction ${refundLockup.id}, holding 18,000,000 sats.`,
        );

        const build = el<HTMLButtonElement>("build");
        expect(build.disabled).toEqual(false);
        build.click();

        expect(status("build-status").state).toEqual("good");
        expect(el("result").hidden).toEqual(false);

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
            `${direct.amountOut.toLocaleString("en-US")} sats`,
        );
        expect(el("res-id").textContent).toEqual(built.id);
        expect(el("send-text").textContent).toContain(
            'from block 951,200 on; before that the answer is "non-final"',
        );
    });

    test("fills in the swap's payout address for a claim, and builds it", () => {
        type("key", testMnemonic);
        type("swap", fileText);
        choose("do-claim");

        expect(el<HTMLInputElement>("address").value).toEqual(
            swap.file.claimAddress,
        );
        expect(el("address-hint").textContent).toContain(
            "Filled in from the swap's rescue file",
        );
        expect(el("address-label").textContent).toContain("Spamcoin (SHA-256)");

        // The refund's transaction is not the one a claim spends
        type("lockup", refundLockup.hex);
        expect(status("lockup-status").state).toEqual("bad");
        expect(el<HTMLButtonElement>("build").disabled).toEqual(true);

        type("lockup", claimLockup.hex);
        expect(status("lockup-status").state).toEqual("good");
        el<HTMLButtonElement>("build").click();

        const built = parse(el<HTMLTextAreaElement>("tx").value);
        expect(hex.encode(built.getInput(0).txid!)).toEqual(claimLockup.id);
        expect(built.getInput(0).finalScriptWitness!.length).toEqual(4);
        expect(el("res-chain").textContent).toEqual("Spamcoin (SHA-256)");
        expect(el("send-text").textContent).toContain(
            "well before block 950,400",
        );
    });

    test("takes the filled-in address back when the choice changes", () => {
        type("key", testMnemonic);
        type("swap", fileText);
        choose("do-claim");
        expect(el<HTMLInputElement>("address").value).not.toEqual("");

        el<HTMLInputElement>("do-claim").checked = false;
        choose("do-refund");
        expect(el<HTMLInputElement>("address").value).toEqual("");
        expect(el("address-hint").textContent).toEqual("");

        // An address the person typed stays
        type("address", destination);
        el<HTMLInputElement>("do-refund").checked = false;
        choose("do-claim");
        expect(el<HTMLInputElement>("address").value).toEqual(destination);
    });

    test("says when the lockup holds another amount than the swap expected", () => {
        const short = lockupTransaction(
            swap.file.refundDetails.lockupAddress,
            17_000_000,
        );
        fillRefund();
        type("lockup", short.hex);
        expect(status("lockup-status").text).toContain(
            "holding 17,000,000 sats. The swap expected 18,000,000 sats; the transaction will send what the lockup holds.",
        );
    });

    test("withdraws the transaction as soon as a field changes", () => {
        fillRefund();
        el<HTMLButtonElement>("build").click();
        expect(el<HTMLTextAreaElement>("tx").value).not.toEqual("");

        type("fee", "4");
        expect(el("result").hidden).toEqual(true);
        expect(el<HTMLTextAreaElement>("tx").value).toEqual("");
        expect(status("build-status").text).toEqual("");
    });

    test.each([
        ["fee", "0"],
        ["fee", "1001"],
        ["fee", ""],
        ["address", "  "],
        ["lockup", ""],
        ["key", ""],
    ])("keeps the button off while %s is %j", (id, value) => {
        fillRefund();
        expect(el<HTMLButtonElement>("build").disabled).toEqual(false);
        type(id, value);
        expect(el<HTMLButtonElement>("build").disabled).toEqual(true);
    });

    test("makes no transaction for an address it cannot pay", () => {
        fillRefund();
        type("address", "not an address");
        el<HTMLButtonElement>("build").click();

        expect(status("build-status").state).toEqual("bad");
        expect(status("build-status").text).toMatch(
            /is not an address this page can pay on mainnet.* No transaction was made\.$/,
        );
        expect(el("result").hidden).toEqual(true);
        expect(el<HTMLTextAreaElement>("tx").value).toEqual("");
    });

    test("reads the key and the swap from chosen files", async () => {
        const give = (id: string, text: string) => {
            const input = el<HTMLInputElement>(id);
            Object.defineProperty(input, "files", {
                configurable: true,
                value: [{ text: () => Promise.resolve(text) }],
            });
            input.dispatchEvent(new Event("change", { bubbles: true }));
        };

        give("key-file", JSON.stringify({ mnemonic: testMnemonic }));
        give("swap-file", fileText);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(status("key-status").state).toEqual("good");
        expect(status("pair-status").state).toEqual("good");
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

        fillRefund();
        el<HTMLButtonElement>("build").click();
        el<HTMLButtonElement>("copy").click();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(copied).toEqual([el<HTMLTextAreaElement>("tx").value]);
        expect(status("copy-status")).toEqual({
            text: "Copied.",
            state: "good",
        });
    });

    test("clears everything on request", () => {
        fillRefund();
        el<HTMLButtonElement>("build").click();
        el<HTMLButtonElement>("forget").click();

        for (const id of ["key", "swap", "lockup", "address", "tx"]) {
            expect(el<HTMLInputElement>(id).value).toEqual("");
        }
        expect(el<HTMLInputElement>("fee").value).toEqual("2");
        expect(el<HTMLInputElement>("do-refund").checked).toEqual(false);
        expect(el("result").hidden).toEqual(true);
        expect(el("swap-summary").hidden).toEqual(true);
        expect(status("key-status").text).toEqual("");
        expect(el<HTMLButtonElement>("build").disabled).toEqual(true);
    });
});
