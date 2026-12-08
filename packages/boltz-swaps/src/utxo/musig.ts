import type { Transaction } from "@scure/btc-signer";
import {
    Musig,
    TaprootUtils,
    type Types,
    cooperativeSighash,
    cooperativeWitness,
} from "boltz-core";

import { getSighashMode } from "../config.ts";

export interface ECKeys {
    privateKey: Uint8Array;
    publicKey: Uint8Array;
}

export type SpentOutput = { script: Uint8Array; amount: bigint };

export const createMusig = (
    ourKeys: ECKeys,
    theirPublicKey: Uint8Array,
): Musig.MusigKeyAgg =>
    Musig.create(new Uint8Array(ourKeys.privateKey), [
        // The key of the provider always comes first
        theirPublicKey,
        new Uint8Array(ourKeys.publicKey),
    ]);

export const tweakMusig = (
    musig: Musig.MusigKeyAgg,
    tree: Types.TapTree,
): Musig.MusigKeyAgg => TaprootUtils.tweakMusig(musig, tree);

// The message both parties sign with MuSig2 for a cooperative key-path spend
// of input `index`. SwapSha (stage 3): BTC on the BLAKE2b chain uses Knots
// SIGHASH_UNIFIED (0x21), as the provider does, so the spend cannot be
// replayed on the SHA-256 chain; Spamcoin keeps BIP341 SIGHASH_DEFAULT.
export const hashForWitnessV1 = (
    asset: string,
    inputs: SpentOutput[],
    tx: Transaction,
    index: number,
): Uint8Array =>
    cooperativeSighash(
        tx,
        index,
        inputs.map(({ script, amount }) => ({ script, amount })),
        getSighashMode(asset),
    );

// Key-path witness from the aggregated MuSig2 signature: 64 bytes, or 65
// with the 0x21 hash type byte on the BLAKE2b chain.
export const cooperativeKeyPathWitness = (
    asset: string,
    aggregatedSignature: Uint8Array,
): Uint8Array[] =>
    cooperativeWitness(aggregatedSignature, getSighashMode(asset));
