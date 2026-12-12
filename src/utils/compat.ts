import type { Transaction as BtcTransaction } from "@scure/btc-signer";
import { equalBytes } from "@scure/btc-signer/utils.js";
import { isBolt12Offer } from "boltz-swaps/invoice";
import {
    type UtxoNetwork,
    decodeAddress as utxoDecodeAddress,
    getNetwork as utxoGetNetwork,
} from "boltz-swaps/utxo";

import { config } from "../config";
import { BTC, LN } from "../consts/Assets";
import { extractAddress, extractInvoice, isInvoice, isLnurl } from "./invoice";

// SwapSha: BTC (BLAKE2b) and Spamcoin (SHA-256) use the same address
// formats, so an address alone cannot say which chain it is for. The pair
// decides the chain; probing only falls back to BTC when the expected asset
// does not match.
const possibleUserInputTypes = [LN, BTC];

// Both chains decode addresses the same way, so the asset does not change
// the result; callers still pass it to say which chain they mean.
const decodeAddress = (_asset: string, addr: string) =>
    utxoDecodeAddress(addr, config.network as UtxoNetwork);

const getNetwork = (_asset: string, network?: string) =>
    utxoGetNetwork((network ?? config.network) as UtxoNetwork);

const validateAddress = (asset: string, addr: string): boolean => {
    try {
        decodeAddress(asset, addr);
        return true;
    } catch {
        return false;
    }
};

const probeUserInputOption = (asset: string, input: string): boolean => {
    if (asset === LN) {
        const invoice = extractInvoice(input) ?? "";
        return isLnurl(invoice) || isInvoice(invoice) || isBolt12Offer(invoice);
    }

    try {
        decodeAddress(asset, extractAddress(input));
        return true;
    } catch {
        return false;
    }
};

const probeUserInput = (
    expectedAsset: string,
    input: string,
): string | null => {
    if (typeof input !== "string") {
        return null;
    }

    if (expectedAsset !== "" && probeUserInputOption(expectedAsset, input)) {
        return expectedAsset;
    }

    for (const asset of possibleUserInputTypes) {
        if (probeUserInputOption(asset, input)) {
            return asset;
        }
    }

    return null;
};

const findOutputByScript = (tx: BtcTransaction, targetScript: Uint8Array) => {
    for (let i = 0; i < tx.outputsLength; i++) {
        const out = tx.getOutput(i);
        if (out.script && equalBytes(out.script, targetScript)) {
            return out;
        }
    }
    return undefined;
};

// SwapSha B4: every output of the transaction that pays the script, by index
const findOutputIndexesByScript = (
    tx: BtcTransaction,
    targetScript: Uint8Array,
): number[] => {
    const indexes: number[] = [];
    for (let i = 0; i < tx.outputsLength; i++) {
        const out = tx.getOutput(i);
        if (out.script && equalBytes(out.script, targetScript)) {
            indexes.push(i);
        }
    }
    return indexes;
};

export {
    findOutputByScript,
    findOutputIndexesByScript,
    validateAddress,
    getNetwork,
    decodeAddress,
    probeUserInput,
};
