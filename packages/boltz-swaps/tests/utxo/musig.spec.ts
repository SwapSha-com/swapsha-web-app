import { secp256k1 } from "@noble/curves/secp256k1.js";
import { OutScript, SigHash, Transaction } from "@scure/btc-signer";
import { Musig, cooperativeSighash } from "boltz-core";

import { setBoltzSwapsConfig } from "../../src/config.ts";
import { AssetKind } from "../../src/types.ts";
import {
    cooperativeKeyPathWitness,
    createMusig,
    hashForWitnessV1,
    tweakMusig,
} from "../../src/utxo/musig.ts";

// SwapSha (stage 3): BTC is on the BLAKE2b chain and signs with Knots
// SIGHASH_UNIFIED (0x21); Spamcoin ("SHA256") keeps BIP341 SIGHASH_DEFAULT.
const swapshaAssets = {
    BTC: { type: AssetKind.UTXO, blake2b: true },
    SHA256: { type: AssetKind.UTXO },
};

const ourPrivateKey = new Uint8Array(32).fill(1);
const ourKeys = {
    privateKey: ourPrivateKey,
    publicKey: secp256k1.getPublicKey(ourPrivateKey, true),
};
const theirPublicKey = secp256k1.getPublicKey(new Uint8Array(32).fill(2), true);

const spent = [
    {
        script: OutScript.encode({
            type: "tr",
            pubkey: secp256k1
                .getPublicKey(new Uint8Array(32).fill(3), true)
                .subarray(1),
        }),
        amount: 100_000n,
    },
];

const makeTx = () => {
    const tx = new Transaction({ version: 2 });
    tx.addInput({ txid: new Uint8Array(32).fill(4), index: 0 });
    tx.addOutput({
        script: OutScript.encode({
            type: "wpkh",
            hash: new Uint8Array(20).fill(5),
        }),
        amount: 99_000n,
    });
    return tx;
};

beforeEach(() => {
    setBoltzSwapsConfig({ assets: swapshaAssets });
});

afterEach(() => {
    setBoltzSwapsConfig({});
});

describe("createMusig", () => {
    test("aggregates the provider's key first, then ours", () => {
        const keyAgg = createMusig(ourKeys, theirPublicKey);

        expect(keyAgg.aggPubkey).toEqual(
            Musig.create(ourPrivateKey, [theirPublicKey, ourKeys.publicKey])
                .aggPubkey,
        );
        expect(keyAgg.aggPubkey).not.toEqual(
            Musig.create(ourPrivateKey, [ourKeys.publicKey, theirPublicKey])
                .aggPubkey,
        );
    });

    test("copies the keys, so changing them afterwards changes nothing", () => {
        const privateKey = new Uint8Array(ourPrivateKey);
        const publicKey = new Uint8Array(ourKeys.publicKey);
        const keyAgg = createMusig({ privateKey, publicKey }, theirPublicKey);

        privateKey.fill(9);
        publicKey.fill(9);

        expect(keyAgg.myPublicKey).toEqual(ourKeys.publicKey);
    });
});

describe("tweakMusig", () => {
    test("applies the Taproot tweak of the swap tree", () => {
        const keyAgg = createMusig(ourKeys, theirPublicKey);
        const leaf = { version: 0xc0, output: new Uint8Array([0x51]) };

        const tweaked = tweakMusig(keyAgg, leaf as never);

        expect(tweaked.aggPubkey).not.toEqual(keyAgg.aggPubkey);
    });
});

describe("hashForWitnessV1", () => {
    test("BTC signs the SIGHASH_UNIFIED (0x21) message", () => {
        const tx = makeTx();

        expect(hashForWitnessV1("BTC", spent, tx, 0)).toEqual(
            cooperativeSighash(tx, 0, spent, "unified"),
        );
    });

    test("Spamcoin signs the BIP341 SIGHASH_DEFAULT message", () => {
        const tx = makeTx();

        expect(hashForWitnessV1("SHA256", spent, tx, 0)).toEqual(
            tx.preimageWitnessV1(
                0,
                spent.map((o) => o.script),
                SigHash.DEFAULT,
                spent.map((o) => o.amount),
            ),
        );
    });

    test("the two chains sign different messages for the same transaction", () => {
        const tx = makeTx();

        expect(hashForWitnessV1("BTC", spent, tx, 0)).not.toEqual(
            hashForWitnessV1("SHA256", spent, tx, 0),
        );
    });

    test("an asset not marked blake2b signs the legacy message", () => {
        setBoltzSwapsConfig({
            assets: { BTC: { type: AssetKind.UTXO } },
        });
        const tx = makeTx();

        expect(hashForWitnessV1("BTC", spent, tx, 0)).toEqual(
            cooperativeSighash(tx, 0, spent, "legacy"),
        );
    });
});

describe("cooperativeKeyPathWitness", () => {
    const aggregated = new Uint8Array(64).fill(7);

    test("BTC appends the 0x21 hash type byte (65 bytes)", () => {
        const [signature] = cooperativeKeyPathWitness("BTC", aggregated);

        expect(signature).toHaveLength(65);
        expect(signature.subarray(0, 64)).toEqual(aggregated);
        expect(signature[64]).toBe(0x21);
    });

    test("Spamcoin keeps the 64-byte signature", () => {
        expect(cooperativeKeyPathWitness("SHA256", aggregated)).toEqual([
            aggregated,
        ]);
    });
});
