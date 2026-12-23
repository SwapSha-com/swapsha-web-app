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
// The page is a form in six steps, one on screen at a time (the operator, Dec
// 14, after the first real use: on one long page it was easy to miss a detail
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

// Dec 22 (the operator): Spamcoin's small unit is Spamsuits, Bitcoin's
// (BLAKE2b) is sats
const sats = (amount: number, asset: UtxoAsset) =>
    `${amount.toLocaleString("en-US")} ${asset === "SHA256" ? "Spamsuits" : "sats"}`;

const block = (height: number) => height.toLocaleString("en-US");

const made = (seconds: number) =>
    `${new Date(seconds * 1_000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

const legLine = (leg: SwapSummaryLeg) =>
    `${sats(leg.amount, leg.asset)} on ${leg.chain}, at ${leg.address}, time limit block ${block(leg.timeoutBlockHeight)}`;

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

/**
 * What the copy of this page inside the swap page can do and the offline
 * file cannot: ask the install's own two nodes. The swap page hands these in
 * (src/rescue/online.ts); the offline file is mounted without them, and no
 * code that reaches a network is part of it.
 */
export type OnlineHelp = {
    /** The rescue key this browser holds, if it holds one */
    ownKey?: () => string | undefined;
    /** The raw transaction that holds the unspent coins at an address */
    findLockup: (asset: UtxoAsset, address: string) => Promise<string>;
    /** The height of a chain */
    height: (asset: UtxoAsset) => Promise<number>;
    /** What a transaction has to pay at the moment, in sat/vB */
    feeRate?: (asset: UtxoAsset) => Promise<number>;
    /** Gives a transaction to the node; the transaction's id */
    send: (asset: UtxoAsset, transactionHex: string) => Promise<string>;
};

const reason = (error: unknown) =>
    error instanceof Error ? error.message : String(error);

// A claim has to be in a block before the provider's limit, and that limit
// can be near: on the first claim made with this form (Dec 16, swap
// XeIL7UIWbR2C) it was about twelve blocks after the swap was made. From
// this many blocks on, the form says so in so many words.
export const fewBlocks = 6;

// Review finding M4 (Dec 18): with fewer blocks than this left, a claim is
// not built (offline) or not sent (with the own nodes). A claim shows the
// swap's secret; one that has not confirmed when the provider's block comes
// can be answered with the provider's refund, and the secret then takes the
// user's own payment. On Dec 17 a claim went out with one block left.
// Follow-up review N4 (Dec 19): the same count as the swap page's
// minBlocksLeftToClaim (src/utils/swapChecks.ts).
export const tooFewBlocks = 4;

// The fee rate the form starts from, in sat/vB. A refund can wait a block or
// two; a claim cannot, so it starts higher and doubles what the node gives.
export const startingFee = (leg: RescueLegName, nodeRate?: number) => {
    const floor = leg === "claim" ? 5 : 2;
    if (nodeRate === undefined || !Number.isFinite(nodeRate)) {
        return floor;
    }
    return Math.min(
        Math.max(Math.ceil(nodeRate) * (leg === "claim" ? 2 : 1), floor),
        maxFeePerVbyte,
    );
};

/** A node's refusal, in words for the person; the node's own words follow */
export const explainRefusal = (words: string): string => {
    const said = ` (Your node said: ${words})`;
    if (/insufficient fee|rejecting replacement|less fees than/i.test(words)) {
        return `A transaction for these coins is already waiting at your node, and this one does not pay enough more to take its place, so the node keeps the first. Nothing is lost. To speed it up, go back to step 5, set a higher fee rate, build and send again.${said}`;
    }
    if (/non-final/i.test(words)) {
        return `The chain has not reached the block this transaction needs. Nothing is lost: check the block height and send it again later.${said}`;
    }
    if (
        /missingorspent|missing-inputs|already in (block )?chain|already known/i.test(
            words,
        )
    ) {
        return `These coins are no longer there to take, or this transaction is already known: a claim or a refund for them has probably gone through already. Look up the address on a block explorer.${said}`;
    }
    return `Your node did not take it: ${words}`;
};

export const mount = (
    root: Document | ShadowRoot,
    buildId = "",
    online?: OnlineHelp,
) => {
    // Inside the swap page this lives in a shadow root, apart from that
    // page's own styles and names
    const doc = "defaultView" in root ? root : root.ownerDocument;

    const get = <T extends HTMLElement>(id: string) => {
        const element = root.getElementById(id);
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

    const say = (
        id: string,
        text: string,
        state: "" | "good" | "bad" | "warn" = "",
    ) => {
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
    let keyFromFile: { name: string; text: string; own?: true } | undefined;
    let state: State = { ok: [] };
    let step = 1;
    let built: RescueTransaction | undefined;
    let prefilled = "";
    // The fee rate stays the person's once they have typed one
    let feeTyped = false;
    let sent = false;
    // What was sent from here for a swap's coins: a second transaction for
    // the same coins is only ever a raise of the fee
    let earlier: { coins: string; fee: number; id: string } | undefined;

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
            `Takes the ${sats(summary.claim.amount, summary.claim.asset)} the provider locked on ${summary.claim.chain}. Sending this transaction shows the swap's secret on the chain, and with it the provider can take your payment: that is the swap completing. Send it only while the provider's lockup is confirmed, and well before block ${block(summary.claim.timeoutBlockHeight)} of that chain: from that block on the provider can take its lockup back. That block can be near, as little as two hours after the swap was made, so do not leave a claim for later.`;
        get("refund-text").textContent =
            `Takes back the ${sats(summary.refund.amount, summary.refund.asset)} you paid on ${summary.refund.chain}. It cannot be sent before block ${block(summary.refund.timeoutBlockHeight)} of that chain: until then every node answers "non-final". Do not use this for a swap whose coins you have received.`;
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
        // Asked for a claim only, and only where the form cannot ask a node
        get("height-row").hidden =
            online !== undefined || state.leg !== "claim";
        // The introduction is for arriving; after that the room is the step's
        get("intro").hidden = step !== 1 || online !== undefined;
        get("intro-online").hidden = step !== 1 || online === undefined;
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
                    : keyFromFile.own
                      ? "Using the rescue key this browser holds. Its words are not shown."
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
            if (!feeTyped) {
                fee.value = String(leg === undefined ? 2 : startingFee(leg));
            }
            suggestFee(side?.asset);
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
                    `Found the lockup: output ${output.vout} of transaction ${output.transactionId}, holding ${sats(output.amount, describeSwap(file)[leg].asset)}.${
                        output.amount === output.expected
                            ? ""
                            : ` The swap expected ${sats(output.expected, describeSwap(file)[leg].asset)}; the transaction will send what the lockup holds.`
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
        sent = false;
        tx.value = "";
        say("build-status", "");
        say("copy-status", "");
        say("copy-address-status", "");
        say("find-status", "");
        say("height-status", "");
        say("send-status", "");
        get<HTMLButtonElement>("send").disabled = true;
        get("send").textContent = "Send it through my node";
    };

    // With the own nodes at hand: what the chain asks for at the moment,
    // unless the person has typed a rate of their own
    const suggestFee = (asset: UtxoAsset | undefined) => {
        if (online?.feeRate === undefined || asset === undefined || feeTyped) {
            return;
        }
        online.feeRate(asset).then(
            (rate) => {
                if (
                    feeTyped ||
                    state.file === undefined ||
                    state.leg === undefined ||
                    describeSwap(state.file)[state.leg].asset !== asset ||
                    !Number.isFinite(rate)
                ) {
                    return;
                }
                fee.value = String(startingFee(state.leg, rate));
                refresh();
            },
            // The rate in the field stays; the person can set it
            () => undefined,
        );
    };

    const coinsOf = (result: RescueTransaction) =>
        `${state.file?.id ?? ""}/${result.leg}`;

    // The send button, once the chain's height allows a send. After a first
    // send for the same coins, a second is a raise of the fee or nothing.
    const offerSend = (result: RescueTransaction) => {
        const send = get<HTMLButtonElement>("send");
        const before =
            earlier !== undefined && earlier.coins === coinsOf(result)
                ? earlier
                : undefined;

        send.textContent =
            before === undefined
                ? "Send it through my node"
                : "Send it to raise the fee";
        if (before === undefined) {
            send.disabled = false;
            return;
        }
        if (result.fee <= before.fee) {
            send.disabled = true;
            say(
                "send-status",
                `You already sent a transaction for these coins, with a fee of ${sats(before.fee, result.asset)} (${before.id}). This one pays no more, so a node would keep the first. If the first is slow, go back to step 5 and set a higher fee rate.`,
                "bad",
            );
            return;
        }
        send.disabled = false;
        say(
            "send-status",
            `You already sent a transaction for these coins, with a fee of ${sats(before.fee, result.asset)}. Sending this one takes its place with a fee of ${sats(result.fee, result.asset)}.`,
        );
    };

    // With the own nodes at hand: whether the transaction may be sent now.
    // A refund is taken once the chain has reached its block; a claim only
    // while the chain is still below the provider's.
    const checkHeight = () => {
        const result = built;
        if (online === undefined || result === undefined || sent) {
            return;
        }
        const send = get<HTMLButtonElement>("send");
        send.disabled = true;
        say(
            "height-status",
            `Asking your ${result.chain} node for its height...`,
        );

        online.height(result.asset).then(
            (height) => {
                if (built !== result || sent) {
                    return;
                }
                const limit = result.timeoutBlockHeight;
                const now = `Your ${result.chain} node is at block ${block(height)}.`;
                if (result.leg === "refund") {
                    if (height >= limit) {
                        say(
                            "height-status",
                            `${now} Block ${block(limit)} is reached: the refund can be sent.`,
                            "good",
                        );
                        offerSend(result);
                    } else {
                        say(
                            "height-status",
                            `${now} The refund can be sent from block ${block(limit)} on: ${block(limit - height)} blocks to go.`,
                            "bad",
                        );
                    }
                } else if (height < limit && limit - height < tooFewBlocks) {
                    const left = limit - height;
                    say(
                        "height-status",
                        `${now} Only ${block(left)} ${left === 1 ? "block is" : "blocks are"} left before block ${block(limit)}: too few for a claim to confirm in time, so it is not sent from here. Do not send it elsewhere either. Once the swap's own time limit has passed, take your payment back with a refund.`,
                        "bad",
                    );
                } else if (height < limit) {
                    const left = limit - height;
                    if (left <= fewBlocks) {
                        say(
                            "height-status",
                            `${now} Only ${block(left)} ${left === 1 ? "block is" : "blocks are"} left before block ${block(limit)}. Send the claim now, with a fee rate that gets it into the next block; if it would not make it, do not send it.`,
                            "warn",
                        );
                    } else {
                        say(
                            "height-status",
                            `${now} ${block(left)} blocks are left before block ${block(limit)}: send the claim now.`,
                            "good",
                        );
                    }
                    offerSend(result);
                } else {
                    say(
                        "height-status",
                        `${now} Block ${block(limit)} has passed: do not send this claim.`,
                        "bad",
                    );
                }
            },
            (error) => {
                if (built === result) {
                    say("height-status", reason(error), "bad");
                }
            },
        );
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
        get("res-in").textContent = sats(result.amountIn, result.asset);
        get("res-fee").textContent = sats(result.fee, result.asset);
        get("res-out").textContent =
            `${sats(result.amountOut, result.asset)} at ${address.value.trim()}`;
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

        // Without the own nodes the form cannot see the chain, so for a
        // claim the person reads the height off a block explorer
        if (online === undefined && leg === "claim") {
            const limit = file.claimDetails.timeoutBlockHeight;
            const now = Number(get<HTMLInputElement>("height").value);
            if (!Number.isInteger(now) || now <= 0) {
                say(
                    "build-status",
                    "Enter the chain's block height right now, from a block explorer. No transaction was made.",
                    "bad",
                );
                return;
            }
            if (limit - now < tooFewBlocks) {
                say(
                    "build-status",
                    limit - now <= 0
                        ? `Block ${block(limit)} has passed, so the provider can take its lockup back. A claim is no longer built. Take your payment back with a refund once its own time limit has passed. No transaction was made.`
                        : `Only ${block(limit - now)} ${limit - now === 1 ? "block is" : "blocks are"} left before block ${block(limit)}: too few for a claim to confirm in time. Take your payment back with a refund once its own time limit has passed. No transaction was made.`,
                    "bad",
                );
                return;
            }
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
        checkHeight();
    });

    get("check-height").addEventListener("click", checkHeight);

    get("send").addEventListener("click", () => {
        const result = built;
        if (online === undefined || result === undefined || sent) {
            return;
        }
        const send = get<HTMLButtonElement>("send");
        send.disabled = true;
        say("send-status", `Giving it to your ${result.chain} node...`);

        online.send(result.asset, result.transactionHex).then(
            (id) => {
                if (built !== result) {
                    return;
                }
                sent = true;
                earlier = { coins: coinsOf(result), fee: result.fee, id };
                say(
                    "send-status",
                    `Sent. Your node took it and passes it on. Transaction id: ${id}. Do not send another for these coins unless this one is slow and you raise the fee.`,
                    "good",
                );
            },
            (error) => {
                if (built !== result) {
                    return;
                }
                say("send-status", explainRefusal(reason(error)), "bad");
                send.disabled = false;
            },
        );
    });

    get("find-lockup").addEventListener("click", () => {
        const { file, leg } = state;
        if (online === undefined || file === undefined || leg === undefined) {
            return;
        }
        const side = describeSwap(file)[leg];
        const find = get<HTMLButtonElement>("find-lockup");
        find.disabled = true;
        say(
            "find-status",
            `Your ${side.chain} node is looking. This can take several minutes, up to a quarter of an hour...`,
        );

        online.findLockup(side.asset, side.address).then(
            (transactionHex) => {
                find.disabled = false;
                if (state.file !== file || state.leg !== leg) {
                    return;
                }
                lockup.value = transactionHex;
                changed();
                say("find-status", "Found on your node.", "good");
            },
            (error) => {
                find.disabled = false;
                say("find-status", reason(error), "bad");
            },
        );
    });

    get("own-key").addEventListener("click", () => {
        const own = online?.ownKey?.();
        if (own === undefined) {
            return;
        }
        keyFromFile = { name: "this browser", text: own, own: true };
        key.value = "";
        keyFile.value = "";
        changed();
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

    for (const field of [swap, lockup, address]) {
        field.addEventListener("input", changed);
    }
    fee.addEventListener("input", () => {
        feeTyped = true;
        changed();
    });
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
        get<HTMLInputElement>("height").value = "";
        feeTyped = false;
        earlier = undefined;
        for (const input of actions) {
            input.checked = false;
        }
        prefilled = "";
        remembered.clear();
        changed();
    });

    // What only one of the two copies has: the offline file or the swap
    // page's copy with the own nodes
    for (const part of root.querySelectorAll<HTMLElement>("[data-online]")) {
        part.hidden = online === undefined;
    }
    for (const part of root.querySelectorAll<HTMLElement>("[data-offline]")) {
        part.hidden = online !== undefined;
    }
    get("own-key-row").hidden = online?.ownKey?.() === undefined;

    get("build-id").textContent = buildId === "" ? "unknown" : buildId;
    get("not-started").hidden = true;
    refresh();
};
