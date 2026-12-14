import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import { Address, Transaction, p2wpkh } from "@scure/btc-signer";
import { SwapTreeSerializer, swapTree } from "boltz-core";
import { SwapType } from "boltz-swaps/types";
import {
    type UtxoAsset,
    createMusig,
    getNetwork,
    tweakMusig,
} from "boltz-swaps/utxo";

import { derivePreimage } from "../../src/utils/rescueDerivation";
import { deriveKey } from "../../src/utils/rescueFile";
import {
    type SwapRescueFile,
    type SwapRescueLeg,
    swapRescueFileKind,
    swapRescueFileVersion,
} from "../../src/utils/swapRescueFileFormat";

// A swap as the swap page and the provider would have made it, built here
// from a rescue key anyone can read and keys of the provider's that are
// plain numbers. Nothing in it has ever held a coin.

/** The well-known test words; never a key of anyone's */
export const testMnemonic =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

export const otherMnemonic =
    "legal winner thank year wave sausage worth useful legal winner thank yellow";

const providerKey = (byte: number) => {
    const privateKey = new Uint8Array(32).fill(byte);
    return { privateKey, publicKey: secp256k1.getPublicKey(privateKey, true) };
};

export const providerRefundLegKey = providerKey(0x11);
export const providerClaimLegKey = providerKey(0x22);

export const refundKeyIndex = 7;
export const claimKeyIndex = 8;

export const refundTimeout = 951_200;
export const claimTimeout = 950_400;

const userKey = (mnemonic: string, index: number) => {
    const key = deriveKey({ mnemonic }, index, "BTC" as never);
    return { privateKey: key.privateKey!, publicKey: key.publicKey! };
};

const lockupAddress = (
    ours: ReturnType<typeof userKey>,
    theirs: Uint8Array,
    tree: ReturnType<typeof swapTree>,
) =>
    Address(getNetwork("mainnet")).encode({
        type: "tr",
        pubkey: new Uint8Array(
            tweakMusig(createMusig(ours, theirs), tree.tree).aggPubkey,
        ),
    });

export type Fixture = {
    mnemonic: string;
    file: SwapRescueFile;
    refundKey: ReturnType<typeof userKey>;
    claimKey: ReturnType<typeof userKey>;
    preimage: Uint8Array;
};

export const makeSwap = (
    from: UtxoAsset,
    to: UtxoAsset,
    amounts: { refund: number; claim: number } = {
        refund: 18_000_000,
        claim: 49_535,
    },
    mnemonic = testMnemonic,
): Fixture => {
    const refundKey = userKey(mnemonic, refundKeyIndex);
    const claimKey = userKey(mnemonic, claimKeyIndex);
    const preimage = derivePreimage(claimKey.privateKey);
    const preimageHash = sha256(preimage);

    // The user's lockup: the provider claims it, the user refunds it
    const refundTree = swapTree(
        false,
        preimageHash,
        providerRefundLegKey.publicKey,
        refundKey.publicKey,
        refundTimeout,
    );
    // The provider's lockup: the user claims it, the provider refunds it
    const claimTree = swapTree(
        false,
        preimageHash,
        claimKey.publicKey,
        providerClaimLegKey.publicKey,
        claimTimeout,
    );

    const leg = (
        tree: ReturnType<typeof swapTree>,
        ours: ReturnType<typeof userKey>,
        theirs: Uint8Array,
        keyIndex: number,
        timeoutBlockHeight: number,
        amount: number,
    ): SwapRescueLeg => ({
        tree: SwapTreeSerializer.serializeSwapTree(tree) as never,
        keyIndex,
        lockupAddress: lockupAddress(ours, theirs, tree),
        serverPublicKey: hex.encode(theirs),
        timeoutBlockHeight,
        amount,
    });

    return {
        mnemonic,
        refundKey,
        claimKey,
        preimage,
        file: {
            kind: swapRescueFileKind,
            version: swapRescueFileVersion,
            network: "mainnet",
            id: "fixtureSwap1",
            type: SwapType.Chain,
            createdAt: 1_797_000_000,
            from,
            to,
            preimageHash: hex.encode(preimageHash),
            claimAddress: destination,
            refundDetails: leg(
                refundTree,
                refundKey,
                providerRefundLegKey.publicKey,
                refundKeyIndex,
                refundTimeout,
                amounts.refund,
            ),
            claimDetails: leg(
                claimTree,
                claimKey,
                providerClaimLegKey.publicKey,
                claimKeyIndex,
                claimTimeout,
                amounts.claim,
            ),
        },
    };
};

/** An address of a wallet, to send a rescue to */
const destinationOutput = p2wpkh(
    secp256k1.getPublicKey(new Uint8Array(32).fill(0x33), true),
    getNetwork("mainnet"),
);
export const destination = destinationOutput.address!;
export const destinationScript = destinationOutput.script;

/** A transaction that pays `amount` to `address` as its second output */
export const lockupTransaction = (address: string, amount: number) => {
    const network = getNetwork("mainnet");
    const tx = new Transaction({ allowUnknownOutputs: true });
    tx.addInput({
        txid: new Uint8Array(32).fill(0x44),
        index: 3,
        sequence: 0xfffffffd,
    });
    tx.addOutputAddress(destination, 1_377n, network);
    tx.addOutputAddress(address, BigInt(amount), network);
    return {
        hex: hex.encode(tx.unsignedTx),
        id: tx.id,
        vout: 1,
        script: tx.getOutput(1).script!,
    };
};
