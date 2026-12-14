import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import { validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { Address, OutScript, Transaction } from "@scure/btc-signer";
import {
    type ClaimDetails,
    Musig,
    Networks,
    OutputType,
    type RefundDetails,
    SwapTreeSerializer,
    TaprootUtils,
    constructClaimTransaction,
    constructRefundTransaction,
    detectSwap,
    targetFee,
} from "boltz-core";

import {
    derivePreimage,
    getPath,
    mnemonicToHDKey,
} from "../utils/rescueDerivation";
import {
    type SwapRescueFile,
    type SwapRescueLeg,
    validateSwapRescueFile,
} from "../utils/swapRescueFileFormat";

// SwapSha B5 stage 2 (blueprint D36 item 3, D68): what the offline rescue
// page does, without the page. From the 12-word rescue key, one swap's
// rescue file and the raw lockup transaction it builds a signed transaction
// that needs nobody else:
//
//   refund: the user's own lockup back, valid from its timeout block on;
//   claim:  the provider's lockup, with the swap's secret from the key.
//
// Both spend through the swap tree's script, so the provider signs nothing
// and is asked nothing.
//
// The keys and the secret come from the code the swap page uses for a swap
// of its own (rescueFile.ts). The transactions are built with boltz-core the
// way boltz-swaps/utxo builds them for the swap page, and a test holds the
// two against each other. boltz-swaps/utxo itself is left out on purpose: it
// brings the provider's API client with it, and no part of this page is to
// hold code that can ask the network for anything. The page's build checks
// that (build-rescue.mjs).

/** Something the person at the page can put right; the message is for them */
export class RescueError extends Error {}

export type RescueLegName = "refund" | "claim";

export type UtxoAsset = "BTC" | "SHA256";
export type UtxoNetwork = "mainnet" | "testnet" | "regtest";

type Keys = { privateKey: Uint8Array; publicKey: Uint8Array };

export const chainNames: Record<UtxoAsset, string> = {
    BTC: "Bitcoin (BLAKE2b)",
    SHA256: "Spamcoin (SHA-256)",
};

const networks = {
    mainnet: Networks.bitcoin,
    testnet: Networks.testnet,
    regtest: Networks.regtest,
};

// Claims and refunds are signed for their chain: unified (0x21, Knots
// SIGHASH_UNIFIED) on the BLAKE2b chain, so a spend there cannot be sent
// again on the SHA-256 chain, and the usual way (BIP341) on the SHA-256
// chain. The same two modes boltz-swaps/utxo takes from the page's
// configuration.
const sighashModes: Record<UtxoAsset, "unified" | "legacy"> = {
    BTC: "unified",
    SHA256: "legacy",
};

/** Below this a node does not pass an output on */
export const dustLimit = 546;

export const minFeePerVbyte = 1;
export const maxFeePerVbyte = 1_000;

const isAsset = (value: string): value is UtxoAsset =>
    value === "BTC" || value === "SHA256";

const isHex = (value: string, bytes?: number) =>
    /^([0-9a-f]{2})+$/i.test(value) &&
    (bytes === undefined || value.length === bytes * 2);

/** The 12 words, typed or pasted, or the rescue key file's text */
export const readRescueKey = (text: string): string => {
    let words = text;
    if (text.trim().startsWith("{")) {
        try {
            const file = JSON.parse(text) as { mnemonic?: unknown };
            if (typeof file.mnemonic !== "string") {
                throw new Error("no words");
            }
            words = file.mnemonic;
        } catch {
            throw new RescueError(
                "This is not a rescue key file: it has no 12 words in it.",
            );
        }
    }

    const list = words
        .toLowerCase()
        .split(/[\s,]+/)
        .filter((word) => word !== "");
    if (list.length !== 12) {
        throw new RescueError(
            `A rescue key has 12 words; this has ${list.length}.`,
        );
    }

    const mnemonic = list.join(" ");
    if (!validateMnemonic(mnemonic, wordlist)) {
        throw new RescueError(
            "These 12 words are not a rescue key: check the spelling and the order of each word.",
        );
    }
    return mnemonic;
};

const checkLeg = (leg: SwapRescueLeg, name: string) => {
    const leaves = [leg.tree.claimLeaf, leg.tree.refundLeaf];
    if (
        leaves.some(
            (leaf) =>
                typeof leaf !== "object" ||
                leaf === null ||
                typeof leaf.output !== "string" ||
                !isHex(leaf.output) ||
                !Number.isInteger(leaf.version),
        ) ||
        !isHex(leg.serverPublicKey, 33) ||
        leg.keyIndex < 0 ||
        leg.timeoutBlockHeight <= 0 ||
        leg.amount <= 0
    ) {
        throw new RescueError(
            `This swap rescue file is damaged: its ${name} part cannot be read.`,
        );
    }
};

/** A swap's rescue file, from its text */
export const readSwapRescueFile = (text: string): SwapRescueFile => {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        throw new RescueError(
            "This is not a swap rescue file: it cannot be read as one.",
        );
    }

    let file: SwapRescueFile;
    try {
        file = validateSwapRescueFile(data);
    } catch (error) {
        throw new RescueError(
            error instanceof Error ? error.message : String(error),
        );
    }

    if (!Object.hasOwn(networks, file.network)) {
        throw new RescueError(
            `This swap rescue file is for the network "${file.network}", which this page does not know.`,
        );
    }
    if (!isAsset(file.from) || !isAsset(file.to) || file.from === file.to) {
        throw new RescueError(
            `This swap rescue file names the coins ${file.from} and ${file.to}; this page knows swaps between BTC and SHA256.`,
        );
    }
    if (!isHex(file.preimageHash, 32)) {
        throw new RescueError(
            "This swap rescue file is damaged: its secret's hash cannot be read.",
        );
    }
    checkLeg(file.refundDetails, "refund");
    checkLeg(file.claimDetails, "claim");

    return file;
};

const legOf = (file: SwapRescueFile, name: RescueLegName) =>
    name === "refund"
        ? { details: file.refundDetails, asset: file.from as UtxoAsset }
        : { details: file.claimDetails, asset: file.to as UtxoAsset };

// The same key the swap page takes for a swap: rescueFile.ts' deriveKey
const keysOf = (mnemonic: string, details: SwapRescueLeg): Keys => {
    const key = mnemonicToHDKey(mnemonic).derive(getPath(details.keyIndex));
    if (key.privateKey === null || key.publicKey === null) {
        throw new Error("the rescue key gave no key for this swap");
    }
    return { privateKey: key.privateKey, publicKey: key.publicKey };
};

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
    a.length === b.length && a.every((byte, index) => byte === b[index]);

const secretOf = (mnemonic: string, file: SwapRescueFile): Uint8Array =>
    derivePreimage(keysOf(mnemonic, file.claimDetails).privateKey);

/** The lockup's key, tree and address as this rescue key and file give them */
const lockupOf = (
    mnemonic: string,
    file: SwapRescueFile,
    name: RescueLegName,
) => {
    const { details, asset } = legOf(file, name);
    const keys = keysOf(mnemonic, details);
    const providerKey = hex.decode(details.serverPublicKey);

    let tree: ReturnType<typeof SwapTreeSerializer.deserializeSwapTree>;
    try {
        tree = SwapTreeSerializer.deserializeSwapTree(details.tree);
    } catch {
        throw new RescueError(
            `This swap rescue file is damaged: its ${name} part cannot be read.`,
        );
    }

    // The key of the provider always comes first
    const keyAgg = Musig.create(new Uint8Array(keys.privateKey), [
        providerKey,
        new Uint8Array(keys.publicKey),
    ]);
    const tweaked = TaprootUtils.tweakMusig(keyAgg, tree.tree);
    const address = Address(networks[file.network as UtxoNetwork]).encode({
        type: "tr",
        pubkey: new Uint8Array(tweaked.aggPubkey),
    });

    return { details, asset, keys, tree, keyAgg, tweaked, address };
};

/**
 * Whether this rescue key is the one this swap was made with: the swap's
 * secret has to come out of it, and both lockup addresses in the file have
 * to be the ones this key gives. Throws a RescueError that says which.
 */
export const checkRescueKey = (mnemonic: string, file: SwapRescueFile) => {
    if (
        !sameBytes(
            sha256(secretOf(mnemonic, file)),
            hex.decode(file.preimageHash),
        )
    ) {
        throw new RescueError(
            `This rescue key does not belong to swap ${file.id}: the swap's secret does not come out of it. Was the swap made with another rescue key?`,
        );
    }

    for (const name of ["refund", "claim"] as const) {
        const lockup = lockupOf(mnemonic, file, name);
        if (lockup.address !== lockup.details.lockupAddress) {
            throw new RescueError(
                `This swap rescue file does not fit together: its ${name} address is ${lockup.details.lockupAddress}, and this rescue key gives ${lockup.address}. The file may be damaged.`,
            );
        }
    }
};

export type SwapSummary = {
    id: string;
    network: string;
    createdAt: number;
    refund: SwapSummaryLeg;
    claim: SwapSummaryLeg;
};

export type SwapSummaryLeg = {
    asset: UtxoAsset;
    chain: string;
    address: string;
    amount: number;
    timeoutBlockHeight: number;
};

/** What the file says about the swap, for the person to check */
export const describeSwap = (file: SwapRescueFile): SwapSummary => {
    const leg = (name: RescueLegName): SwapSummaryLeg => {
        const { details, asset } = legOf(file, name);
        return {
            asset,
            chain: chainNames[asset],
            address: details.lockupAddress,
            amount: details.amount,
            timeoutBlockHeight: details.timeoutBlockHeight,
        };
    };

    return {
        id: file.id,
        network: file.network,
        createdAt: file.createdAt,
        refund: leg("refund"),
        claim: leg("claim"),
    };
};

const cleanHex = (text: string) => text.replace(/\s+/g, "").toLowerCase();

const readTransaction = (lockupTxHex: string): Transaction => {
    const cleaned = cleanHex(lockupTxHex);
    if (!isHex(cleaned)) {
        throw new RescueError(
            "This is not a raw transaction: it has to be the transaction's hex, digits 0 to 9 and letters a to f only.",
        );
    }
    try {
        return Transaction.fromRaw(hex.decode(cleaned), {
            allowUnknownOutputs: true,
            allowUnknownInputs: true,
        });
    } catch {
        throw new RescueError(
            "This hex is not a whole transaction. Copy the raw transaction again.",
        );
    }
};

export type FoundLockup = {
    transactionId: string;
    vout: number;
    amount: number;
    /** What the swap said the lockup would hold */
    expected: number;
};

const locate = (
    mnemonic: string,
    file: SwapRescueFile,
    name: RescueLegName,
    lockupTxHex: string,
) => {
    const lockup = lockupOf(mnemonic, file, name);
    const transaction = readTransaction(lockupTxHex);
    const output = detectSwap(lockup.tweaked.aggPubkey, transaction);
    if (output === undefined) {
        throw new RescueError(
            `This transaction does not pay ${lockup.details.lockupAddress}, the address of ${name === "refund" ? "your payment" : "the provider's lockup"} in this swap. Is it the right transaction, of the right chain (${chainNames[lockup.asset]})?`,
        );
    }

    return { ...lockup, transaction, output };
};

/** Where in the pasted transaction the lockup is, and how much it holds */
export const findLockup = (
    mnemonic: string,
    file: SwapRescueFile,
    name: RescueLegName,
    lockupTxHex: string,
): FoundLockup => {
    const found = locate(mnemonic, file, name, lockupTxHex);

    return {
        transactionId: found.transaction.id,
        vout: found.output.vout,
        amount: Number(found.output.amount),
        expected: found.details.amount,
    };
};

export type RescueRequest = {
    mnemonic: string;
    file: SwapRescueFile;
    lockupTxHex: string;
    /** Where the coins go: an address of the same chain as the lockup */
    address: string;
    feePerVbyte: number;
};

export type RescueTransaction = {
    leg: RescueLegName;
    asset: UtxoAsset;
    chain: string;
    transactionHex: string;
    transactionId: string;
    /** The lockup's amount, what arrives at the address, and the difference */
    amountIn: number;
    amountOut: number;
    fee: number;
    /**
     * refund: the block from which a node takes the transaction;
     * claim: the block from which the provider can take its lockup back
     */
    timeoutBlockHeight: number;
};

const checkRequest = (request: RescueRequest, asset: UtxoAsset) => {
    const network = request.file.network as UtxoNetwork;

    if (
        !Number.isFinite(request.feePerVbyte) ||
        request.feePerVbyte < minFeePerVbyte ||
        request.feePerVbyte > maxFeePerVbyte
    ) {
        throw new RescueError(
            `The fee rate has to be between ${minFeePerVbyte} and ${maxFeePerVbyte} sat/vB.`,
        );
    }

    const address = request.address.trim();
    try {
        const decoded = Address(networks[network]).decode(address);
        if (decoded === undefined) {
            throw new Error("no address");
        }
        return OutScript.encode(decoded);
    } catch {
        throw new RescueError(
            `"${address}" is not an address this page can pay on ${network}. It has to be an address of a wallet on the ${chainNames[asset]} chain.`,
        );
    }
};

// The signature of a script spend sits first in the witness. On the BLAKE2b
// chain it has to end in 0x21 (SIGHASH_UNIFIED); on the SHA-256 chain it
// must not, or it would be a signature for the other chain.
const checkSignature = (transaction: Transaction, asset: UtxoAsset) => {
    const signature = transaction.getInput(0).finalScriptWitness?.[0];
    const unified =
        signature !== undefined &&
        signature.length === 65 &&
        signature[64] === 0x21;
    const legacy =
        signature !== undefined &&
        (signature.length === 64 ||
            (signature.length === 65 && signature[64] === 0x01));

    if (asset === "BTC" ? !unified : !legacy) {
        throw new Error(
            `the transaction is not signed the way the ${chainNames[asset]} chain asks for`,
        );
    }
};

const finish = (
    leg: RescueLegName,
    asset: UtxoAsset,
    transaction: Transaction,
    lockup: { transactionId: string; vout: number; amount: number },
    destination: Uint8Array,
    timeoutBlockHeight: number,
): RescueTransaction => {
    if (transaction.inputsLength !== 1 || transaction.outputsLength !== 1) {
        throw new Error("the transaction has more than one input or output");
    }

    const input = transaction.getInput(0);
    if (
        input.txid === undefined ||
        hex.encode(input.txid) !== lockup.transactionId ||
        input.index !== lockup.vout
    ) {
        throw new Error("the transaction does not spend the lockup");
    }

    const output = transaction.getOutput(0);
    if (
        output.script === undefined ||
        output.amount === undefined ||
        !sameBytes(output.script, destination)
    ) {
        throw new Error("the transaction does not pay the address given");
    }

    checkSignature(transaction, asset);

    const amountOut = Number(output.amount);
    return {
        leg,
        asset,
        chain: chainNames[asset],
        transactionHex: transaction.hex,
        transactionId: transaction.id,
        amountIn: lockup.amount,
        amountOut,
        fee: lockup.amount - amountOut,
        timeoutBlockHeight,
    };
};

const tooSmall = (amount: number, feePerVbyte: number) =>
    new RescueError(
        `At ${feePerVbyte} sat/vB the fee leaves too little of the ${amount} sats in this lockup to send. Try a lower fee rate.`,
    );

/**
 * The user's own lockup back. The transaction carries the swap's timeout as
 * its lock time: a node takes it from that block on and calls it "non-final"
 * before.
 */
export const buildRefund = (request: RescueRequest): RescueTransaction => {
    const { mnemonic, file } = request;
    checkRescueKey(mnemonic, file);

    const found = locate(mnemonic, file, "refund", request.lockupTxHex);
    const destination = checkRequest(request, found.asset);
    const amount = Number(found.output.amount);
    const timeout = found.details.timeoutBlockHeight;

    const details = [
        {
            ...found.output,
            cooperative: false,
            swapTree: found.tree,
            privateKey: found.keys.privateKey,
            type: OutputType.Taproot,
            transactionId: found.transaction.id,
            internalKey: found.keyAgg.aggPubkey,
        },
    ] as unknown as RefundDetails[];

    let transaction: Transaction;
    try {
        transaction = targetFee(request.feePerVbyte, (fee) =>
            constructRefundTransaction(
                details,
                destination,
                timeout,
                fee,
                true,
                sighashModes[found.asset],
            ),
        );
    } catch (error) {
        throw tooSmallOr(error, amount, request.feePerVbyte);
    }

    if (transaction.lockTime !== timeout) {
        throw new Error("the refund does not carry the swap's timeout");
    }

    return checkAmount(
        finish(
            "refund",
            found.asset,
            transaction,
            {
                transactionId: found.transaction.id,
                vout: found.output.vout,
                amount,
            },
            destination,
            timeout,
        ),
        request.feePerVbyte,
    );
};

/**
 * The provider's lockup, with the swap's secret. Sending it shows the secret
 * on the chain, and with it the provider can take the user's payment: that
 * is the swap completing. It has to confirm before the provider's timeout.
 */
export const buildClaim = (request: RescueRequest): RescueTransaction => {
    const { mnemonic, file } = request;
    checkRescueKey(mnemonic, file);

    const found = locate(mnemonic, file, "claim", request.lockupTxHex);
    const destination = checkRequest(request, found.asset);
    const amount = Number(found.output.amount);

    const details = [
        {
            ...found.output,
            cooperative: false,
            swapTree: found.tree,
            privateKey: found.keys.privateKey,
            type: OutputType.Taproot,
            transactionId: found.transaction.id,
            internalKey: found.keyAgg.aggPubkey,
            preimage: secretOf(mnemonic, file),
        },
    ] as unknown as ClaimDetails[];

    let transaction: Transaction;
    try {
        transaction = targetFee(request.feePerVbyte, (fee) =>
            constructClaimTransaction(
                details,
                destination,
                fee,
                true,
                undefined,
                false,
                sighashModes[found.asset],
            ),
        );
    } catch (error) {
        throw tooSmallOr(error, amount, request.feePerVbyte);
    }

    return checkAmount(
        finish(
            "claim",
            found.asset,
            transaction,
            {
                transactionId: found.transaction.id,
                vout: found.output.vout,
                amount,
            },
            destination,
            found.details.timeoutBlockHeight,
        ),
        request.feePerVbyte,
    );
};

// The signing code throws its own errors for a fee that eats the amount;
// say that plainly. Anything else is passed on as it is.
const tooSmallOr = (error: unknown, amount: number, feePerVbyte: number) => {
    // 200 vB is more than either transaction weighs
    if (amount - feePerVbyte * 200 < dustLimit) {
        return tooSmall(amount, feePerVbyte);
    }
    return error instanceof Error ? error : new Error(String(error));
};

const checkAmount = (
    transaction: RescueTransaction,
    feePerVbyte: number,
): RescueTransaction => {
    if (transaction.amountOut < dustLimit || transaction.fee < 0) {
        throw tooSmall(transaction.amountIn, feePerVbyte);
    }
    return transaction;
};
