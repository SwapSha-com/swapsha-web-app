import type { SwapRescueFile } from "../utils/swapRescueFileFormat";
import {
    type FoundLockup,
    type RescueLegName,
    type RescueTransaction,
    type SwapSummaryLeg,
    type UtxoAsset,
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
// DOM on purpose: the page has to be one file, so it brings no framework, no
// stylesheet of its own and no text files. All the work is in core.ts; this
// only reads the fields and shows the answers.
//
// The page is a form in six steps, one on screen at a time (Mike, Dec 14,
// after the first real use: on one long page it was easy to miss a detail
// and to pick the wrong thing). A step opens only when the one before it
// checks out, and the row across the top shows where one is.
//
// Nothing here is stored, logged or sent. What is typed lives in the fields
// and goes when the page does. A rescue key is never put on the screen
// unless the person asks for it: a key read from a file stays in memory.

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

const block = (height: number) => height.toLocaleString("en-US");

const made = (seconds: number) =>
    `${new Date(seconds * 1_000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

const legLine = (leg: SwapSummaryLeg) =>
    `${sats(leg.amount)} on ${leg.chain}, at ${leg.address}, time limit block ${block(leg.timeoutBlockHeight)}`;

// Where a person can look a transaction up and send one, by name only: the
// page links to nothing. Examples, not the only ones.
const explorers: Record<UtxoAsset, string> = {
    BTC: "mempool.guide",
    SHA256: "mempool.space",
};

const actionNames: Record<RescueLegName, string> = {
    claim: "Take the provider's coins",
    refund: "Take my payment back",
};

export const stepCount = 6;

export const mount = (doc: Document, buildId = "") => {
    const get = <T extends HTMLElement>(id: string) => {
        const element = doc.getElementById(id);
        if (element === null) {
            throw new Error(`the page is missing its part "${id}"`);
        }
        return element as T;
    };

    const key = get<HTMLInputElement>("key");
    const keyFile = get<HTMLInputElement>("key-file");
    const keyShow = get<HTMLInputElement>("key-show");
    const swap = get<HTMLTextAreaElement>("swap");
    const swapFile = get<HTMLInputElement>("swap-file");
    const lockup = get<HTMLTextAreaElement>("lockup");
    const address = get<HTMLInputElement>("address");
    const fee = get<HTMLInputElement>("fee");
    const build = get<HTMLButtonElement>("build");
    const tx = get<HTMLTextAreaElement>("tx");
    const steps = get("steps");
    const actions = (["claim", "refund"] as const).map((name) =>
        get<HTMLInputElement>(`do-${name}`),
    );
    const numbers = Array.from({ length: stepCount }, (_, i) => i + 1);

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
        leg?: RescueLegName;
        /** Which steps check out, by their number */
        ok: boolean[];
    };

    // A key read from a file: kept here, never written into a field
    let keyFromFile: { name: string; text: string } | undefined;
    let state: State = { ok: [] };
    let step = 1;
    let built: RescueTransaction | undefined;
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

        get("claim-text").textContent =
            `Takes the ${sats(summary.claim.amount)} the provider locked on ${summary.claim.chain}. Sending this transaction shows the swap's secret on the chain, and with it the provider can take your payment: that is the swap completing. Send it only while the provider's lockup is confirmed, and well before block ${block(summary.claim.timeoutBlockHeight)} of that chain: from that block on the provider can take its lockup back.`;
        get("refund-text").textContent =
            `Takes back the ${sats(summary.refund.amount)} you paid on ${summary.refund.chain}. It cannot be sent before block ${block(summary.refund.timeoutBlockHeight)} of that chain: until then every node answers "non-final". Do not use this for a swap whose coins you have received.`;
    };

    /** The first step that does not check out yet; the result needs a build */
    const reach = () => {
        const open = numbers.find((n) => n < stepCount && !state.ok[n]);
        return open ?? (built === undefined ? stepCount - 1 : stepCount);
    };

    const soFar = () => {
        const parts: string[] = [];
        if (step > 2 && state.file !== undefined) {
            parts.push(`Swap ${state.file.id}`);
        }
        if (step > 3 && state.file !== undefined && state.leg !== undefined) {
            parts.push(
                `${actionNames[state.leg]}, on ${describeSwap(state.file)[state.leg].chain}`,
            );
        }
        return parts.join(" · ");
    };

    const paint = () => {
        const far = reach();
        for (const n of numbers) {
            get(`step-${n}`).hidden = n !== step;
            const pill = get<HTMLButtonElement>(`go-${n}`);
            pill.disabled = n > far;
            pill.dataset.state = n === step ? "now" : n < far ? "done" : "";
            if (n === step) {
                pill.setAttribute("aria-current", "step");
            } else {
                pill.removeAttribute("aria-current");
            }
        }
        for (const n of [1, 2, 3, 4]) {
            get<HTMLButtonElement>(`next-${n}`).disabled = !state.ok[n];
        }
        build.disabled = !state.ok[5];
        // The introduction is for arriving; after that the room is the step's
        get("intro").hidden = step !== 1;
        get("so-far").textContent = soFar();
    };

    const go = (to: number) => {
        const target = Math.min(Math.max(to, 1), reach());
        if (target === step) {
            paint();
            return;
        }
        steps.dataset.move = target < step ? "back" : "on";
        step = target;
        paint();
        get(`title-${step}`).focus();
    };

    // The address belongs to one choice of one swap. A claim goes where the
    // swap was to pay out unless told otherwise; a refund starts empty. An
    // address typed for the other choice is never carried over: both chains
    // write addresses the same way, and the coins of one sent to a wallet of
    // the other are hard to get back.
    const resetAddress = () => {
        const { file, leg } = state;
        prefilled =
            file !== undefined && leg === "claim" ? file.claimAddress : "";
        address.value = prefilled;
    };

    const refresh = () => {
        const keyText = (keyFromFile?.text ?? key.value).trim();
        const swapText = swap.value.trim();
        const hexText = lockup.value.trim();
        const leg = action();
        const before = `${state.file?.id ?? ""}/${state.leg ?? ""}`;

        const mnemonic = show(
            "key-status",
            keyText === ""
                ? undefined
                : once("key", keyText, () =>
                      outcome(() => readRescueKey(keyText)),
                  ),
            () =>
                keyFromFile === undefined
                    ? "These are the 12 words of a rescue key."
                    : `Rescue key read from ${keyFromFile.name}. Its words are not shown.`,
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

        state = { mnemonic, file, leg, ok: [] };
        if (`${file?.id ?? ""}/${leg ?? ""}` !== before) {
            resetAddress();
        }

        get("lockup-hint").textContent =
            side === undefined
                ? ""
                : `Find the transaction that paid this address on the ${side.chain} chain (a block explorer for it: ${explorers[side.asset]}):`;
        get("lockup-address").textContent = side?.address ?? "";
        get("address-label").textContent =
            side === undefined
                ? defaults.addressLabel
                : `An address of your own wallet on the ${side.chain} chain`;
        get("address-chain").textContent =
            side === undefined
                ? ""
                : `Both chains write addresses the same way. This one has to come from your ${side.chain} wallet, not from the other chain's.`;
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
            say("lockup-status", "");
        }

        const rate = Number(fee.value);
        const ok: boolean[] = [];
        ok[1] = mnemonic !== undefined;
        ok[2] = ok[1] && file !== undefined && fits;
        ok[3] = ok[2] && leg !== undefined;
        ok[4] = ok[3] && found !== undefined;
        ok[5] =
            ok[4] &&
            address.value.trim() !== "" &&
            Number.isFinite(rate) &&
            rate >= minFeePerVbyte &&
            rate <= maxFeePerVbyte;
        state.ok = ok;

        // A step whose ground has gone is left for the last one that holds
        go(step);
    };

    // A transaction on the page always belongs to what the fields say now
    const withdraw = () => {
        built = undefined;
        tx.value = "";
        say("build-status", "");
        say("copy-status", "");
        say("copy-address-status", "");
    };

    const changed = () => {
        withdraw();
        refresh();
    };

    const present = (result: RescueTransaction) => {
        const limit = block(result.timeoutBlockHeight);
        get("timing").textContent =
            result.leg === "refund"
                ? `Do not send this before block ${limit} of the ${result.chain} chain. Look up that chain's current block first.`
                : `Send this now, and only while the ${result.chain} chain is still well below block ${limit}.`;
        get("res-chain").textContent = result.chain;
        get("res-in").textContent = sats(result.amountIn);
        get("res-fee").textContent = sats(result.fee);
        get("res-out").textContent =
            `${sats(result.amountOut)} at ${address.value.trim()}`;
        get("res-id").textContent = result.transactionId;
        tx.value = result.transactionHex;

        const where = `on a machine that is online, paste it into the "Broadcast Transaction" page of a block explorer of the ${result.chain} chain (for example ${explorers[result.asset]}), or give it to a node of that chain with sendrawtransaction`;
        get("send-text").textContent =
            result.leg === "refund"
                ? `To send it: ${where}. Sent before block ${limit} it is turned down as "non-final", and nothing is lost by trying again later. The transaction holds no key and pays only the address above.`
                : `To send it: ${where}. Once block ${limit} has passed, do not send it at all. The transaction holds no key and pays only the address above.`;
    };

    build.addEventListener("click", () => {
        withdraw();
        const { mnemonic, file, leg } = state;
        if (
            mnemonic === undefined ||
            file === undefined ||
            leg === undefined ||
            !state.ok[5]
        ) {
            return;
        }

        const request = {
            mnemonic,
            file,
            lockupTxHex: lockup.value,
            address: address.value,
            feePerVbyte: Number(fee.value),
        };
        const result = outcome(() =>
            leg === "refund" ? buildRefund(request) : buildClaim(request),
        );
        if ("error" in result) {
            say(
                "build-status",
                `${result.error} No transaction was made.`,
                "bad",
            );
            return;
        }

        built = result.value;
        present(built);
        go(stepCount);
    });

    const copy = (text: string, statusId: string, byHand: string) => {
        const done = () => say(statusId, "Copied.", "good");
        const failed = () => say(statusId, byHand, "bad");

        const clipboard = doc.defaultView?.navigator.clipboard;
        if (clipboard?.writeText !== undefined) {
            clipboard.writeText(text).then(done, failed);
            return;
        }
        // Without the clipboard the browser copies what is selected, if
        // anything is
        if (doc.execCommand("copy")) {
            done();
        } else {
            failed();
        }
    };

    get("copy").addEventListener("click", () => {
        tx.focus();
        tx.select();
        copy(
            tx.value,
            "copy-status",
            "The browser did not copy it. The transaction is selected: copy it by hand.",
        );
    });

    get("copy-address").addEventListener("click", () => {
        doc.defaultView
            ?.getSelection()
            ?.selectAllChildren(get("lockup-address"));
        copy(
            get("lockup-address").textContent ?? "",
            "copy-address-status",
            "The browser did not copy it. The address is selected: copy it by hand.",
        );
    });

    keyFile.addEventListener("change", () => {
        const chosen = keyFile.files?.[0];
        if (chosen === undefined) {
            return;
        }
        chosen.text().then(
            (text) => {
                // Into memory only: the words do not go into a field
                keyFromFile = { name: chosen.name, text };
                key.value = "";
                changed();
            },
            () =>
                say(
                    "key-status",
                    "The browser could not read this file.",
                    "bad",
                ),
        );
    });
    key.addEventListener("input", () => {
        keyFromFile = undefined;
        keyFile.value = "";
        changed();
    });
    keyShow.addEventListener("change", () => {
        key.type = keyShow.checked ? "text" : "password";
    });

    swapFile.addEventListener("change", () => {
        const chosen = swapFile.files?.[0];
        if (chosen === undefined) {
            return;
        }
        chosen.text().then(
            (text) => {
                swap.value = text.trim();
                changed();
            },
            () =>
                say(
                    "swap-status",
                    "The browser could not read this file.",
                    "bad",
                ),
        );
    });

    for (const field of [swap, lockup, address, fee]) {
        field.addEventListener("input", changed);
    }
    for (const input of actions) {
        input.addEventListener("change", changed);
    }

    for (const n of numbers) {
        get(`go-${n}`).addEventListener("click", () => go(n));
    }
    for (const n of [1, 2, 3, 4]) {
        get(`next-${n}`).addEventListener("click", () => go(n + 1));
    }
    for (const n of [2, 3, 4, 5, 6]) {
        get(`back-${n}`).addEventListener("click", () => go(n - 1));
    }

    get("forget").addEventListener("click", () => {
        keyFromFile = undefined;
        for (const field of [key, swap, lockup, address]) {
            field.value = "";
        }
        keyFile.value = "";
        swapFile.value = "";
        keyShow.checked = false;
        key.type = "password";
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
