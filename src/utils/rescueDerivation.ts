import { sha256 } from "@noble/hashes/sha2.js";
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync } from "@scure/bip39";

// Every swap key sits under this path, at the index the swap was given.
// Here, and not in rescueFile.ts, so that the offline rescue page (src/rescue)
// can take it without the rest of that file.
export const derivationPath = "m/44/0/0/0";

export const getPath = (index: number) => `${derivationPath}/${index}`;

export const mnemonicToHDKey = (mnemonic: string) => {
    const seed = mnemonicToSeedSync(mnemonic);
    return HDKey.fromMasterSeed(seed);
};

export const derivePreimage = (privateKey: Uint8Array): Uint8Array => {
    if (privateKey === null) {
        throw new Error("failed to derive private key");
    }

    return sha256(privateKey);
};
