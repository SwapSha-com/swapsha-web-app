import type { SwapRescueFile } from "../utils/swapRescueFileFormat";
import {
    type FoundLockup,
    type RescueLegName,
    type RescueTransaction,
    type SwapSummaryLeg,
    buildClaim,
    buildRefund,
    checkRescueKey,
    describeSwap,
    findLockup,
    maxFeePerVbyte,
    minFeePerVbyte,
    readRescueKey,
    readSwapRescueFile,
} from "./core";

// SwapSha B5 stage 2 (blueprint D68): the offline rescue page itself. Plain
// DOM on purpose: the page has to be one file that anyone can read through,
// so it brings no framework, no stylesheet of its own and no text files. All
// the work is in core.ts; this only reads the fields and shows the answers.
//
// Nothing here is stored, logged or sent. What is typed lives in the fields
// and goes when the page does.

type Outcome<T> = { value: T } | { error: string };

const outcome = <T>(run: () => T): Outcome<T> => {
    try {
        return { value: run() };
    } catch (error) {
        return {
            error: error instanceof Error ? error.message : String(error),
        };
    }
};

const sats = (amount: number) => `${amount.toLocaleString("en-US")} sats`;

const made = (seconds: number) =>
    `${new Date(seconds * 1_000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

const legLine = (leg: SwapSummaryLeg) =>
    `${sats(leg.amount)} on ${leg.chain}, at ${leg.address}, time limit block ${leg.timeoutBlockHeight.toLocaleString("en-US")}`;

export const mount = (doc: Document, buildId = "") => {
    const get = <T extends HTMLElement>(id: string) => {
        const element = doc.getElementById(id);
        if (element === null) {
            throw new Error(`the page is missing its part "${id}"`);
        }
        return element as T;
    };

    const key = get<HTMLTextAreaElement>("key");
    const keyFile = get<HTMLInputElement>("key-file");
    const swap = get<HTMLTextAreaElement>("swap");
    const swapFile = get<HTMLInputElement>("swap-file");
    const lockup = get<HTMLTextAreaElement>("lockup");
    const address = get<HTMLInputElement>("address");
    const fee = get<HTMLInputElement>("fee");
    const build = get<HTMLButtonElement>("build");
    const result = get("result");
    const tx = get<HTMLTextAreaElement>("tx");
    const actions = (["refund", "claim"] as const).map((name) =>
        get<HTMLInputElement>(`do-${name}`),
    );

    const say = (id: string, text: string, state: "" | "good" | "bad" = "") => {
        const element = get(id);
        element.textContent = text;
        element.dataset.state = state;
    };

    const show = <T>(
        id: string,
        got: Outcome<T> | undefined,
        good: (value: T) => string,
    ): T | undefined => {
        if (got === undefined) {
            say(id, "");
            return undefined;
        }
        if ("error" in got) {
            say(id, got.error, "bad");
            return undefined;
        }
        say(id, good(got.value), "good");
        return got.value;
    };

    // The key and the lockup are worked out again only when what they come
    // from has changed: reading a rescue key takes a moment
    const remembered = new Map<string, { from: string; got: unknown }>();
    const once = <T>(name: string, from: string, run: () => T): T => {
        const last = remembered.get(name);
        if (last !== undefined && last.from === from) {
            return last.got as T;
        }
        const got = run();
        remembered.set(name, { from, got });
        return got;
    };

    const action = (): RescueLegName | undefined =>
        actions.find((input) => input.checked)?.value as
            RescueLegName | undefined;

    const defaults = {
        refund: get("refund-text").textContent ?? "",
        claim: get("claim-text").textContent ?? "",
        addressLabel: get("address-label").textContent ?? "",
    };

    type State = {
        mnemonic?: string;
        file?: SwapRescueFile;
        fits: boolean;
        leg?: RescueLegName;
        lockup?: FoundLockup;
    };

    let state: State = { fits: false };
    let prefilled = "";

    const describe = (file: SwapRescueFile | undefined) => {
        const table = get("swap-summary");
        if (file === undefined) {
            table.hidden = true;
            get("refund-text").textContent = defaults.refund;
            get("claim-text").textContent = defaults.claim;
            return;
        }

        const summary = describeSwap(file);
        get("sum-id").textContent = `${summary.id} (${summary.network})`;
        get("sum-made").textContent = made(summary.createdAt);
        get("sum-refund").textContent = legLine(summary.refund);
        get("sum-claim").textContent = legLine(summary.claim);
        table.hidden = false;

        const refundBlock =
            summary.refund.timeoutBlockHeight.toLocaleString("en-US");
        const claimBlock =
            summary.claim.timeoutBlockHeight.toLocaleString("en-US");
        get("refund-text").textContent =
            `For a swap that did not complete. Takes back the ${sats(summary.refund.amount)} you paid on ${summary.refund.chain}. A node of that chain takes the transaction from block ${refundBlock} on, and answers "non-final" before. Do not use this for a swap whose coins you have received.`;
        get("claim-text").textContent =
            `For a swap where the provider locked its coins and you did not get them. Takes the ${sats(summary.claim.amount)} the provider locked on ${summary.claim.chain}. Sending this transaction shows the swap's secret on the chain, and with it the provider can take your payment: that is the swap completing. Send it only while the provider's lockup is confirmed, and well before block ${claimBlock} of that chain: from that block on the provider can take its lockup back.`;
    };

    const refresh = () => {
        const keyText = key.value.trim();
        const swapText = swap.value.trim();
        const hexText = lockup.value.trim();
        const leg = action();

        const mnemonic = show(
            "key-status",
            keyText === ""
                ? undefined
                : once("key", keyText, () =>
                      outcome(() => readRescueKey(keyText)),
                  ),
            () => "These are the 12 words of a rescue key.",
        );

        const file = show(
            "swap-status",
            swapText === ""
                ? undefined
                : once("swap", swapText, () =>
                      outcome(() => readSwapRescueFile(swapText)),
                  ),
            (read) => `This is the rescue file of swap ${read.id}.`,
        );
        describe(file);

        const fits =
            show(
                "pair-status",
                mnemonic === undefined || file === undefined
                    ? undefined
                    : once("pair", `${mnemonic}\n${swapText}`, () =>
                          outcome(() => {
                              checkRescueKey(mnemonic, file);
                              return true;
                          }),
                      ),
                () => "This rescue key made this swap.",
            ) === true;

        const side =
            file === undefined || leg === undefined
                ? undefined
                : describeSwap(file)[leg];

        get("address-label").textContent =
            side === undefined
                ? defaults.addressLabel
                : `An address of your own wallet on the ${side.chain} chain`;

        // A claim goes where the swap was to pay out, unless told otherwise
        if (address.value === prefilled) {
            prefilled =
                file !== undefined && leg === "claim" ? file.claimAddress : "";
            address.value = prefilled;
        }
        get("address-hint").textContent =
            prefilled !== "" && address.value === prefilled
                ? "Filled in from the swap's rescue file: the address the swap was to pay. Check that it is still yours, or put in another."
                : "";

        let found: FoundLockup | undefined;
        if (
            mnemonic !== undefined &&
            file !== undefined &&
            fits &&
            leg !== undefined
        ) {
            found = show(
                "lockup-status",
                hexText === ""
                    ? undefined
                    : once(
                          "lockup",
                          `${mnemonic}\n${swapText}\n${leg}\n${hexText}`,
                          () =>
                              outcome(() =>
                                  findLockup(mnemonic, file, leg, hexText),
                              ),
                      ),
                (output) =>
                    `Found the lockup: output ${output.vout} of transaction ${output.transactionId}, holding ${sats(output.amount)}.${
                        output.amount === output.expected
                            ? ""
                            : ` The swap expected ${sats(output.expected)}; the transaction will send what the lockup holds.`
                    }`,
            );
        } else {
            say(
                "lockup-status",
                hexText === ""
                    ? ""
                    : "Fill in steps 1 to 3 first; then this is checked.",
            );
        }

        say(
            "lockup-hint",
            side === undefined
                ? ""
                : `The transaction to find is the one that paid ${side.address} on the ${side.chain} chain.`,
        );

        const rate = Number(fee.value);
        state = { mnemonic, file, fits, leg, lockup: found };
        build.disabled = !(
            found !== undefined &&
            address.value.trim() !== "" &&
            Number.isFinite(rate) &&
            rate >= minFeePerVbyte &&
            rate <= maxFeePerVbyte
        );
    };

    // A transaction on the page always belongs to what the fields say now
    const withdraw = () => {
        result.hidden = true;
        tx.value = "";
        say("build-status", "");
        say("copy-status", "");
    };

    const changed = () => {
        withdraw();
        refresh();
    };

    const present = (built: RescueTransaction) => {
        get("res-chain").textContent = built.chain;
        get("res-in").textContent = sats(built.amountIn);
        get("res-fee").textContent = sats(built.fee);
        get("res-out").textContent = sats(built.amountOut);
        get("res-id").textContent = built.transactionId;
        tx.value = built.transactionHex;

        const block = built.timeoutBlockHeight.toLocaleString("en-US");
        get("send-text").textContent =
            built.leg === "refund"
                ? `To send it: on a machine that is online, give it to a node of the ${built.chain} chain with sendrawtransaction, or to a block explorer of that chain that takes raw transactions. The chain takes it from block ${block} on; before that the answer is "non-final", and nothing is lost by trying again later.`
                : `To send it: on a machine that is online, give it to a node of the ${built.chain} chain with sendrawtransaction, or to a block explorer of that chain that takes raw transactions. Send it well before block ${block} of that chain, and not at all once that block has passed.`;
        result.hidden = false;
    };

    build.addEventListener("click", () => {
        withdraw();
        const { mnemonic, file, leg } = state;
        if (mnemonic === undefined || file === undefined || leg === undefined) {
            return;
        }

        const request = {
            mnemonic,
            file,
            lockupTxHex: lockup.value,
            address: address.value,
            feePerVbyte: Number(fee.value),
        };
        const built = outcome(() =>
            leg === "refund" ? buildRefund(request) : buildClaim(request),
        );
        if ("error" in built) {
            say(
                "build-status",
                `${built.error} No transaction was made.`,
                "bad",
            );
            return;
        }

        say("build-status", "The transaction is below.", "good");
        present(built.value);
    });

    get("copy").addEventListener("click", () => {
        tx.focus();
        tx.select();
        const done = () => say("copy-status", "Copied.", "good");
        const failed = () =>
            say(
                "copy-status",
                "The browser did not copy it. The transaction is selected: copy it by hand.",
                "bad",
            );

        const clipboard = doc.defaultView?.navigator.clipboard;
        if (clipboard?.writeText !== undefined) {
            clipboard.writeText(tx.value).then(done, failed);
            return;
        }
        if (doc.execCommand("copy")) {
            done();
        } else {
            failed();
        }
    });

    const readInto =
        (input: HTMLInputElement, field: HTMLTextAreaElement, id: string) =>
        () => {
            const chosen = input.files?.[0];
            if (chosen === undefined) {
                return;
            }
            chosen.text().then(
                (text) => {
                    field.value = text.trim();
                    changed();
                },
                () => say(id, "The browser could not read this file.", "bad"),
            );
        };
    keyFile.addEventListener("change", readInto(keyFile, key, "key-status"));
    swapFile.addEventListener(
        "change",
        readInto(swapFile, swap, "swap-status"),
    );

    for (const field of [key, swap, lockup, address, fee]) {
        field.addEventListener("input", changed);
    }
    for (const input of actions) {
        input.addEventListener("change", changed);
    }

    get("forget").addEventListener("click", () => {
        for (const field of [key, swap, lockup, address]) {
            field.value = "";
        }
        keyFile.value = "";
        swapFile.value = "";
        fee.value = "2";
        for (const input of actions) {
            input.checked = false;
        }
        prefilled = "";
        remembered.clear();
        changed();
    });

    get("build-id").textContent = buildId === "" ? "unknown" : buildId;
    get("not-started").hidden = true;
    refresh();
};
