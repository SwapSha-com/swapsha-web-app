import { schnorr, secp256k1 } from "@noble/curves/secp256k1.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes } from "@noble/hashes/utils.js";
import { hex } from "@scure/base";
import { Transaction } from "@scure/btc-signer";
import { UnifiedSighash } from "boltz-core";
import { setBoltzSwapsConfig } from "boltz-swaps/config";
import { SwapType } from "boltz-swaps/types";
import { refundUtxos } from "boltz-swaps/utxo";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import {
    RescueError,
    type RescueTransaction,
    type UtxoAsset,
    buildClaim,
    buildRefund,
    checkRescueKey,
    describeSwap,
    findLockup,
    readRescueKey,
    readSwapRescueFile,
} from "../../src/rescue/core";
import {
    type Fixture,
    claimTimeout,
    destination,
    destinationScript,
    lockupTransaction,
    makeSwap,
    otherMnemonic,
    refundTimeout,
    testMnemonic,
} from "./fixture";

// What a node checks of a taproot script spend, done here by hand and not
// with the code that built the transaction: the script is in the output's
// key, the signature is the right key's over the chain's own message, and
// the script's conditions hold.

const tagged = (tag: string, ...data: Uint8Array[]) => {
    const tagHash = sha256(new TextEncoder().encode(tag));
    return sha256(concatBytes(tagHash, tagHash, ...data));
};

const compactSize = (length: number) => {
    if (length < 0xfd) {
        return new Uint8Array([length]);
    }
    return new Uint8Array([0xfd, length & 0xff, length >> 8]);
};

const compare = (a: Uint8Array, b: Uint8Array) => {
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
            return a[i] - b[i];
        }
    }
    return 0;
};

const outputKeyOf = (
    leafScript: Uint8Array,
    controlBlock: Uint8Array,
): { key: Uint8Array; odd: boolean } => {
    const leafVersion = controlBlock[0] & 0xfe;
    const internalKey = controlBlock.slice(1, 33);

    let node = tagged(
        "TapLeaf",
        new Uint8Array([leafVersion]),
        compactSize(leafScript.length),
        leafScript,
    );
    for (let at = 33; at < controlBlock.length; at += 32) {
        const sibling = controlBlock.slice(at, at + 32);
        node =
            compare(node, sibling) < 0
                ? tagged("TapBranch", node, sibling)
                : tagged("TapBranch", sibling, node);
    }

    const tweak = tagged("TapTweak", internalKey, node);
    const point = secp256k1.Point.fromBytes(
        concatBytes(new Uint8Array([2]), internalKey),
    ).add(secp256k1.Point.BASE.multiply(BigInt(`0x${hex.encode(tweak)}`)));
    const bytes = point.toBytes(true);
    return { key: bytes.slice(1), odd: bytes[0] === 3 };
};

const parse = (transactionHex: string) =>
    Transaction.fromRaw(hex.decode(transactionHex), {
        allowUnknownOutputs: true,
        allowUnknownInputs: true,
    });

const bip341Message = (
    tx: Transaction,
    lockupScript: Uint8Array,
    amount: bigint,
    leafScript: Uint8Array,
) =>
    tx.preimageWitnessV1(0, [lockupScript], 0, [amount], undefined, leafScript);

const unifiedMessage = (
    tx: Transaction,
    lockupScript: Uint8Array,
    amount: bigint,
    leafScript: Uint8Array,
) =>
    UnifiedSighash.unifiedSighash(
        tx,
        0,
        UnifiedSighash.SIGHASH_ALL_UNIFIED,
        [{ script: lockupScript, amount }],
        UnifiedSighash.UnifiedScriptType.Tapscript,
        { leafScript },
    );

/** Checks the spend as a node of `asset`'s chain would; gives the witness */
const verifySpend = (
    result: RescueTransaction,
    asset: UtxoAsset,
    lockup: { id: string; vout: number; script: Uint8Array; amount: number },
    signer: Uint8Array,
) => {
    const tx = parse(result.transactionHex);
    expect(tx.inputsLength).toEqual(1);
    expect(tx.outputsLength).toEqual(1);

    const input = tx.getInput(0);
    expect(hex.encode(input.txid!)).toEqual(lockup.id);
    expect(input.index).toEqual(lockup.vout);

    const output = tx.getOutput(0);
    expect(hex.encode(output.script!)).toEqual(hex.encode(destinationScript));
    expect(Number(output.amount)).toEqual(result.amountOut);
    expect(result.amountIn).toEqual(lockup.amount);
    expect(result.fee).toEqual(lockup.amount - result.amountOut);

    const witness = input.finalScriptWitness!;
    const controlBlock = witness[witness.length - 1];
    const leafScript = witness[witness.length - 2];
    const signature = witness[0];

    // The script is committed to by the key the lockup pays
    const lockupScript = lockup.script;
    const outputKey = outputKeyOf(leafScript, controlBlock);
    expect(hex.encode(lockupScript)).toEqual(
        `5120${hex.encode(outputKey.key)}`,
    );
    expect((controlBlock[0] & 1) === 1).toEqual(outputKey.odd);
    expect(controlBlock[0] & 0xfe).toEqual(0xc0);

    // The signature is the signer's, over this chain's message and not the
    // other chain's
    const amount = BigInt(lockup.amount);
    const own = bip341Message(tx, lockupScript, amount, leafScript);
    const unified = unifiedMessage(tx, lockupScript, amount, leafScript);
    const xOnly = signer.slice(1);

    if (asset === "BTC") {
        expect(signature.length).toEqual(65);
        expect(signature[64]).toEqual(0x21);
        expect(schnorr.verify(signature.slice(0, 64), unified, xOnly)).toEqual(
            true,
        );
        expect(schnorr.verify(signature.slice(0, 64), own, xOnly)).toEqual(
            false,
        );
    } else {
        expect(signature.length).toEqual(64);
        expect(schnorr.verify(signature, own, xOnly)).toEqual(true);
        expect(schnorr.verify(signature, unified, xOnly)).toEqual(false);
    }

    // Around what was asked for, per virtual byte
    expect(result.fee / tx.vsize).toBeGreaterThanOrEqual(feePerVbyte);
    expect(result.fee / tx.vsize).toBeLessThan(feePerVbyte + 0.2);

    return { tx, witness, leafScript, sequence: input.sequence! };
};

const feePerVbyte = 3;

const refundRequest = (swap: Fixture, lockupTxHex: string) => ({
    mnemonic: swap.mnemonic,
    file: swap.file,
    lockupTxHex,
    address: destination,
    feePerVbyte,
});

const expectRescueError = async (
    run: () => unknown,
    message: string | RegExp,
) => {
    let thrown: unknown;
    try {
        await run();
    } catch (error) {
        thrown = error;
    }
    expect(thrown).toBeInstanceOf(RescueError);
    expect((thrown as Error).message).toMatch(message);
};

const directions: [UtxoAsset, UtxoAsset][] = [
    ["BTC", "SHA256"],
    ["SHA256", "BTC"],
];

describe("offline rescue (B5 stage 2, D68)", () => {
    const realFetch = globalThis.fetch;
    let requests = 0;

    beforeEach(() => {
        requests = 0;
        globalThis.fetch = (() => {
            requests++;
            throw new Error("the rescue code asked for the network");
        }) as never;
    });

    afterEach(() => {
        globalThis.fetch = realFetch;
        expect(requests).toEqual(0);
    });

    describe("the rescue key", () => {
        test("reads 12 words however they are spaced or cased", () => {
            expect(
                readRescueKey(
                    `  ${testMnemonic.toUpperCase().replaceAll(" ", "\n  ")} `,
                ),
            ).toEqual(testMnemonic);
        });

        test("reads the rescue key file", () => {
            expect(
                readRescueKey(JSON.stringify({ mnemonic: testMnemonic })),
            ).toEqual(testMnemonic);
        });

        test("says how many words are missing", async () => {
            await expectRescueError(
                () => readRescueKey("abandon abandon about"),
                "12 words; this has 3",
            );
        });

        test("turns down words that are not a rescue key", async () => {
            await expectRescueError(
                () => readRescueKey(testMnemonic.replace("about", "abandon")),
                "not a rescue key",
            );
        });

        test("turns down a file without the words", async () => {
            await expectRescueError(
                () => readRescueKey(JSON.stringify({ kind: "something" })),
                "not a rescue key file",
            );
        });
    });

    describe("the swap rescue file", () => {
        const text = (change: (file: Record<string, unknown>) => void) => {
            const file = JSON.parse(
                JSON.stringify(makeSwap("BTC", "SHA256").file),
            ) as Record<string, unknown>;
            change(file);
            return JSON.stringify(file);
        };

        test("reads a file as the swap page writes it", () => {
            const { file } = makeSwap("BTC", "SHA256");
            expect(readSwapRescueFile(JSON.stringify(file, null, 2))).toEqual(
                file,
            );
        });

        test.each([
            ["not json at all", "cannot be read as one"],
            [JSON.stringify({ mnemonic: testMnemonic }), "not a SwapSha swap"],
            [text((file) => (file.version = 2)), "has version 2"],
            [text((file) => delete file.claimDetails), "incomplete"],
            [text((file) => (file.network = "liquid")), "does not know"],
            [text((file) => (file.to = "BTC")), "names the coins BTC and BTC"],
            [text((file) => (file.from = "L-BTC")), "names the coins"],
            [text((file) => (file.preimageHash = "zz")), "secret's hash"],
            [
                text((file) => {
                    (
                        file.refundDetails as { serverPublicKey: string }
                    ).serverPublicKey = "02ab";
                }),
                "its refund part",
            ],
            [
                text((file) => {
                    (
                        file.claimDetails as {
                            tree: { claimLeaf: { output: string } };
                        }
                    ).tree.claimLeaf.output = "not hex";
                }),
                "its claim part",
            ],
        ])("turns down a file that is not one [%#]", async (input, message) => {
            await expectRescueError(() => readSwapRescueFile(input), message);
        });

        test("describes the swap for the person to check", () => {
            const { file } = makeSwap("BTC", "SHA256");
            expect(describeSwap(file)).toEqual({
                id: "fixtureSwap1",
                network: "mainnet",
                createdAt: 1_797_000_000,
                refund: {
                    asset: "BTC",
                    chain: "Bitcoin (BLAKE2b)",
                    address: file.refundDetails.lockupAddress,
                    amount: 18_000_000,
                    timeoutBlockHeight: refundTimeout,
                },
                claim: {
                    asset: "SHA256",
                    chain: "Spamcoin (SHA-256)",
                    address: file.claimDetails.lockupAddress,
                    amount: 49_535,
                    timeoutBlockHeight: claimTimeout,
                },
            });
        });
    });

    describe("the key and the file together", () => {
        test("takes the key the swap was made with", () => {
            const swap = makeSwap("BTC", "SHA256");
            checkRescueKey(swap.mnemonic, swap.file);
        });

        test("turns down another rescue key", async () => {
            const swap = makeSwap("BTC", "SHA256");
            await expectRescueError(
                () => checkRescueKey(otherMnemonic, swap.file),
                "does not belong to swap fixtureSwap1",
            );
        });

        test.each(["refund", "claim"] as const)(
            "turns down a file whose %s address is not the key's",
            async (name) => {
                const swap = makeSwap("BTC", "SHA256");
                const other = makeSwap(
                    "SHA256",
                    "BTC",
                    undefined,
                    otherMnemonic,
                );
                swap.file[`${name}Details`].lockupAddress =
                    other.file[`${name}Details`].lockupAddress;
                await expectRescueError(
                    () => checkRescueKey(swap.mnemonic, swap.file),
                    `does not fit together: its ${name} address`,
                );
            },
        );

        test("turns down a file with another provider key", async () => {
            const swap = makeSwap("BTC", "SHA256");
            swap.file.refundDetails.serverPublicKey =
                swap.file.claimDetails.serverPublicKey;
            await expectRescueError(
                () => checkRescueKey(swap.mnemonic, swap.file),
                "its refund address",
            );
        });
    });

    describe("finding the lockup", () => {
        test("finds the output and its amount", () => {
            const swap = makeSwap("BTC", "SHA256");
            const lockup = lockupTransaction(
                swap.file.refundDetails.lockupAddress,
                17_999_000,
            );
            expect(
                findLockup(swap.mnemonic, swap.file, "refund", lockup.hex),
            ).toEqual({
                transactionId: lockup.id,
                vout: 1,
                amount: 17_999_000,
                expected: 18_000_000,
            });
        });

        test("reads hex with line breaks and capitals", () => {
            const swap = makeSwap("BTC", "SHA256");
            const lockup = lockupTransaction(
                swap.file.claimDetails.lockupAddress,
                49_535,
            );
            const untidy = ` ${lockup.hex.toUpperCase().slice(0, 40)}\n${lockup.hex.slice(40)}\n`;
            expect(
                findLockup(swap.mnemonic, swap.file, "claim", untidy).vout,
            ).toEqual(1);
        });

        test("turns down the other leg's transaction", async () => {
            const swap = makeSwap("BTC", "SHA256");
            const lockup = lockupTransaction(
                swap.file.claimDetails.lockupAddress,
                49_535,
            );
            await expectRescueError(
                () =>
                    findLockup(swap.mnemonic, swap.file, "refund", lockup.hex),
                /does not pay .* your payment .*Bitcoin \(BLAKE2b\)/,
            );
        });

        test("turns down what is not a transaction", async () => {
            const swap = makeSwap("BTC", "SHA256");
            const lockup = lockupTransaction(
                swap.file.refundDetails.lockupAddress,
                18_000_000,
            );
            await expectRescueError(
                () =>
                    findLockup(
                        swap.mnemonic,
                        swap.file,
                        "refund",
                        lockup.id + " is the id",
                    ),
                "not a raw transaction",
            );
            await expectRescueError(
                () =>
                    findLockup(
                        swap.mnemonic,
                        swap.file,
                        "refund",
                        lockup.hex.slice(0, 60),
                    ),
                "not a whole transaction",
            );
        });
    });

    describe.each(directions)("a swap from %s to %s", (from, to) => {
        test("refunds the user's own lockup after its timeout", async () => {
            const swap = makeSwap(from, to);
            const address = swap.file.refundDetails.lockupAddress;
            const lockup = lockupTransaction(address, 18_000_000);

            const result = buildRefund(refundRequest(swap, lockup.hex));
            expect(result.leg).toEqual("refund");
            expect(result.asset).toEqual(from);
            expect(result.timeoutBlockHeight).toEqual(refundTimeout);

            const spend = verifySpend(
                result,
                from,
                { ...lockup, amount: 18_000_000 },
                swap.refundKey.publicKey,
            );
            expect(result.transactionId).toEqual(spend.tx.id);

            // <refund key> OP_CHECKSIGVERIFY <timeout> OP_CHECKLOCKTIMEVERIFY
            expect(spend.witness.length).toEqual(3);
            expect(hex.encode(spend.leafScript)).toEqual(
                `20${hex.encode(swap.refundKey.publicKey.slice(1))}ad03${hex.encode(
                    new Uint8Array([
                        refundTimeout & 0xff,
                        (refundTimeout >> 8) & 0xff,
                        refundTimeout >> 16,
                    ]),
                )}b1`,
            );
            // The timeout holds: a node takes this from that block on
            expect(spend.tx.lockTime).toEqual(refundTimeout);
            expect(spend.sequence).toBeLessThan(0xffffffff);
        });

        test("claims the provider's lockup with the swap's secret", () => {
            const swap = makeSwap(from, to);
            const address = swap.file.claimDetails.lockupAddress;
            const lockup = lockupTransaction(address, 49_535);

            const result = buildClaim(refundRequest(swap, lockup.hex));
            expect(result.leg).toEqual("claim");
            expect(result.asset).toEqual(to);
            expect(result.timeoutBlockHeight).toEqual(claimTimeout);

            const spend = verifySpend(
                result,
                to,
                { ...lockup, amount: 49_535 },
                swap.claimKey.publicKey,
            );

            // OP_HASH160 <hash> OP_EQUALVERIFY <claim key> OP_CHECKSIG, with
            // the secret in the witness
            expect(spend.witness.length).toEqual(4);
            const preimage = spend.witness[1];
            expect(preimage.length).toEqual(32);
            expect(hex.encode(sha256(preimage))).toEqual(
                swap.file.preimageHash,
            );
            expect(hex.encode(spend.leafScript)).toEqual(
                `a914${hex.encode(ripemd160(sha256(preimage)))}8820${hex.encode(
                    swap.claimKey.publicKey.slice(1),
                )}ac`,
            );
        });
    });

    // The swap page's own code for a refund without the provider, given the
    // same swap: everything but the signature, which is made with fresh
    // randomness each time, has to come out the same.
    describe.each(directions)(
        "against the swap page's code, from %s to %s",
        (from, to) => {
            beforeEach(() => {
                setBoltzSwapsConfig({
                    assets: { BTC: { blake2b: true }, SHA256: {} } as never,
                    boltzApiUrl: "http://the-provider.invalid",
                    cooperativeDisabled: true,
                    network: "mainnet",
                });
            });

            test("builds the same refund", async () => {
                const swap = makeSwap(from, to);
                const details = swap.file.refundDetails;
                const lockup = lockupTransaction(
                    details.lockupAddress,
                    18_000_000,
                );

                const ours = parse(
                    buildRefund(refundRequest(swap, lockup.hex)).transactionHex,
                );
                const theirs = parse(
                    (
                        await refundUtxos({
                            id: swap.file.id,
                            swapType: SwapType.Chain,
                            asset: from,
                            network: "mainnet",
                            swapTree: details.tree,
                            claimPublicKey: details.serverPublicKey,
                            refundKeys: swap.refundKey,
                            lockups: [
                                {
                                    lockupTxHex: lockup.hex,
                                    timeoutBlockHeight:
                                        details.timeoutBlockHeight,
                                },
                            ],
                            refundAddress: destination,
                            feePerVbyte,
                            nLockTime: details.timeoutBlockHeight,
                            cooperative: false,
                        })
                    ).transactionHex,
                );

                expect(ours.id).toEqual(theirs.id);
                const [ourWitness, theirWitness] = [ours, theirs].map(
                    (tx) => tx.getInput(0).finalScriptWitness!,
                );
                expect(ourWitness.length).toEqual(theirWitness.length);
                expect(ourWitness[0].length).toEqual(theirWitness[0].length);
                const rest = (witness: Uint8Array[]) =>
                    witness.slice(1).map((item) => hex.encode(item));
                expect(rest(ourWitness)).toEqual(rest(theirWitness));
            });
        },
    );

    describe("what can go wrong", () => {
        const swap = makeSwap("BTC", "SHA256");
        const lockup = lockupTransaction(
            swap.file.refundDetails.lockupAddress,
            18_000_000,
        );
        const request = refundRequest(swap, lockup.hex);

        test("another rescue key", async () => {
            await expectRescueError(
                () => buildRefund({ ...request, mnemonic: otherMnemonic }),
                "does not belong",
            );
        });

        test.each([
            "",
            "bc1qnotanaddress",
            "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx",
        ])("an address that cannot be paid: %s", async (address) => {
            await expectRescueError(
                () => buildRefund({ ...request, address }),
                "not an address this page can pay on mainnet",
            );
        });

        test.each([0, 0.5, 1_001, Number.NaN])(
            "a fee rate out of range: %s",
            async (rate) => {
                await expectRescueError(
                    () => buildRefund({ ...request, feePerVbyte: rate }),
                    "between 1 and 1000 sat/vB",
                );
            },
        );

        test.each([
            [700, 3],
            [20_000, 900],
        ])(
            "a lockup of %s sats at %s sat/vB leaves nothing to send",
            async (amount, rate) => {
                const small = lockupTransaction(
                    swap.file.refundDetails.lockupAddress,
                    amount,
                );
                await expectRescueError(
                    () =>
                        buildRefund({
                            ...request,
                            lockupTxHex: small.hex,
                            feePerVbyte: rate,
                        }),
                    "Try a lower fee rate",
                );
                const smallClaim = lockupTransaction(
                    swap.file.claimDetails.lockupAddress,
                    amount,
                );
                await expectRescueError(
                    () =>
                        buildClaim({
                            ...request,
                            lockupTxHex: smallClaim.hex,
                            feePerVbyte: rate,
                        }),
                    "Try a lower fee rate",
                );
            },
        );

        test("a claim with the refund's transaction", async () => {
            await expectRescueError(
                () => buildClaim(request),
                /does not pay .* the provider's lockup/,
            );
        });
    });
});
