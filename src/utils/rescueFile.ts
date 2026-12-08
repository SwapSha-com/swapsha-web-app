import type { HDKey } from "@scure/bip32";
import { generateMnemonic, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

import type { AssetType } from "../consts/Assets";
import { derivePreimage, mnemonicToHDKey } from "./rescueDerivation";

export enum Errors {
    InvalidFile = "invalid file",
    NotAllElementsHaveAnId = "not all elements have an id",
    InvalidMnemonic = "invalid mnemonic",
}

export type RescueFile = {
    mnemonic: string;
};

export const derivationPath = "m/44/0/0/0";

const getPath = (index: number) => `${derivationPath}/${index}`;

export const getXpub = (rescueFile: RescueFile) => {
    return mnemonicToHDKey(rescueFile.mnemonic).publicExtendedKey;
};

export const generateRescueFile = (): RescueFile => ({
    mnemonic: generateMnemonic(wordlist),
});

export const deriveKey = (
    rescueFile: RescueFile,
    index: number,
    // Every SwapSha asset uses the same Bitcoin-style path
    _asset: AssetType,
    hdKey?: HDKey,
) => {
    const derivationPath = getPath(index);

    if (!hdKey) {
        return mnemonicToHDKey(rescueFile.mnemonic).derive(derivationPath);
    }
    return hdKey.derive(derivationPath);
};

export const validateRescueFile = (
    data: Record<string, string | object | number | boolean>,
): RescueFile => {
    if (!("mnemonic" in data)) {
        throw Errors.InvalidFile;
    }

    if (!validateMnemonic(data.mnemonic as string, wordlist)) {
        throw Errors.InvalidMnemonic;
    }

    getXpub(data as RescueFile);

    return data as RescueFile;
};

export const derivePreimageFromRescueKey = (
    rescueKey: RescueFile,
    keyIndex: number,
    asset: AssetType,
    hdKey?: HDKey,
): Buffer => {
    const privateKey = deriveKey(rescueKey, keyIndex, asset, hdKey).privateKey;
    if (privateKey === null) {
        throw new Error("missing private key for preimage derivation");
    }

    return Buffer.from(derivePreimage(privateKey));
};
