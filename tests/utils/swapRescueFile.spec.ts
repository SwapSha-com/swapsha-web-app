import { SwapType } from "boltz-swaps/types";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { config } from "../../src/config";
import type { ChainSwap, SomeSwap } from "../../src/utils/swapCreator";
import {
    buildSwapRescueFile,
    downloadSwapRescueFile,
    getSwapRescueFileName,
    hasSwapRescueFile,
    needsSwapRescueFile,
    swapRescueFileKind,
    swapRescueFileVersion,
    validateSwapRescueFile,
} from "../../src/utils/swapRescueFile";

// SwapSha B5 (D68): one small file per swap, saved before the user pays

const { downloadJson } = vi.hoisted(() => ({
    downloadJson: vi.fn<(...args: unknown[]) => void>(),
}));

vi.mock("../../src/utils/download", () => ({ downloadJson }));

const preimage = "11".repeat(32);
const preimageHash =
    "02d449a31fbb267c8f352e9968a79e3e5fc95c1bbeaa502fd6454ebde5a4bedc";

const tree = (tag: string) => ({
    claimLeaf: { version: 192, output: `${tag}01` },
    refundLeaf: { version: 192, output: `${tag}02` },
});

const swap = {
    id: "3en6NcyaPomF",
    type: SwapType.Chain,
    version: 2,
    date: 1_797_115_606_123,
    assetSend: "BTC",
    assetReceive: "SHA256",
    sendAmount: 200_000,
    receiveAmount: 198_584,
    preimage,
    claimAddress: "bc1qclaimaddress",
    claimPrivateKeyIndex: 7,
    refundPrivateKeyIndex: 8,
    lockupDetails: {
        swapTree: tree("aa"),
        lockupAddress: "bc1puserlockup",
        serverPublicKey: "02aa",
        timeoutBlockHeight: 985_979,
        amount: 200_000,
        bip21: "bitcoin:bc1puserlockup?amount=0.002",
    },
    claimDetails: {
        swapTree: tree("bb"),
        lockupAddress: "bc1pproviderlockup",
        serverPublicKey: "03bb",
        timeoutBlockHeight: 979_892,
        amount: 198_695,
    },
} as unknown as ChainSwap;

const expected = {
    kind: "swapsha-swap-rescue",
    version: 1,
    network: config.network,
    id: "3en6NcyaPomF",
    type: "chain",
    createdAt: 1_797_115_606,
    from: "BTC",
    to: "SHA256",
    preimageHash,
    claimAddress: "bc1qclaimaddress",
    refundDetails: {
        tree: tree("aa"),
        keyIndex: 8,
        lockupAddress: "bc1puserlockup",
        serverPublicKey: "02aa",
        timeoutBlockHeight: 985_979,
        amount: 200_000,
    },
    claimDetails: {
        tree: tree("bb"),
        keyIndex: 7,
        lockupAddress: "bc1pproviderlockup",
        serverPublicKey: "03bb",
        timeoutBlockHeight: 979_892,
        amount: 198_695,
    },
};

describe("swapRescueFile (D68)", () => {
    beforeEach(() => {
        downloadJson.mockReset();
    });

    test("kind and version", () => {
        expect(swapRescueFileKind).toEqual("swapsha-swap-rescue");
        expect(swapRescueFileVersion).toEqual(1);
    });

    test("holds both lockups: the user's to refund, the provider's to claim", () => {
        expect(buildSwapRescueFile(swap)).toEqual(expected);
    });

    test("holds no key and no preimage, only the preimage's hash", () => {
        const file = buildSwapRescueFile(swap);
        const written = JSON.stringify(file);

        expect(written).not.toContain(preimage);
        expect(written).toContain(preimageHash);
        expect(Object.keys(file).sort()).toEqual(
            [
                "claimAddress",
                "claimDetails",
                "createdAt",
                "from",
                "id",
                "kind",
                "network",
                "preimageHash",
                "refundDetails",
                "to",
                "type",
                "version",
            ].sort(),
        );
        expect(written).not.toMatch(/mnemonic|privateKey|bip21/i);
    });

    test("refuses a swap whose keys do not come from the rescue key", () => {
        expect(() =>
            buildSwapRescueFile({
                ...swap,
                refundPrivateKeyIndex: undefined,
            } as ChainSwap),
        ).toThrow(/refund key does not come from the rescue key/);
        expect(() =>
            buildSwapRescueFile({
                ...swap,
                claimPrivateKeyIndex: undefined,
            } as ChainSwap),
        ).toThrow(/claim key does not come from the rescue key/);
    });

    test("names the file after the swap and downloads it readable", () => {
        expect(getSwapRescueFileName(swap)).toEqual(
            "swapsha-swap-3en6NcyaPomF-DO-NOT-DELETE",
        );

        downloadSwapRescueFile(swap);
        expect(downloadJson).toHaveBeenCalledTimes(1);
        expect(downloadJson).toHaveBeenCalledWith(
            "swapsha-swap-3en6NcyaPomF-DO-NOT-DELETE",
            expected,
            true,
        );
    });

    test("chain swaps get a file", () => {
        expect(hasSwapRescueFile(swap)).toBe(true);
        expect(
            hasSwapRescueFile({
                ...swap,
                type: SwapType.Submarine,
            } as unknown as SomeSwap),
        ).toBe(false);
        expect(hasSwapRescueFile(null)).toBe(false);
        expect(hasSwapRescueFile(undefined)).toBe(false);
    });

    test.each([
        ["a new swap", {}, true],
        ["a swap the provider has created", { status: "swap.created" }, true],
        ["a swap whose file was saved", { rescueFileSaved: true }, false],
        [
            "a swap from before B5 that is already paid",
            { status: "transaction.mempool" },
            false,
        ],
        [
            "a swap from before B5 that has completed",
            { status: "transaction.claimed" },
            false,
        ],
        ["a Lightning swap type", { type: SwapType.Submarine }, false],
    ])("%s", (_name, changes, needed) => {
        expect(
            needsSwapRescueFile({ ...swap, ...changes } as unknown as SomeSwap),
        ).toBe(needed);
    });

    test("no swap needs no file", () => {
        expect(needsSwapRescueFile(null)).toBe(false);
        expect(needsSwapRescueFile(undefined)).toBe(false);
    });

    describe("reading a file back", () => {
        const read = () =>
            JSON.parse(JSON.stringify(buildSwapRescueFile(swap))) as Record<
                string,
                unknown
            >;

        test("accepts what the page wrote", () => {
            expect(validateSwapRescueFile(read())).toEqual(expected);
        });

        test("says when it is another kind of file", () => {
            expect(() => validateSwapRescueFile({ mnemonic: "a b c" })).toThrow(
                "This is not a SwapSha swap rescue file.",
            );
            expect(() => validateSwapRescueFile(null)).toThrow(
                "This is not a SwapSha swap rescue file.",
            );
            expect(() => validateSwapRescueFile("text")).toThrow(
                "This is not a SwapSha swap rescue file.",
            );
        });

        test("says when the version is not one it reads", () => {
            expect(() =>
                validateSwapRescueFile({ ...read(), version: 2 }),
            ).toThrow(/has version 2; this page reads version 1/);
        });

        test("says when it is incomplete", () => {
            const noClaim = read();
            delete noClaim.claimDetails;
            expect(() => validateSwapRescueFile(noClaim)).toThrow(
                "This swap rescue file is incomplete.",
            );

            const file = read();
            expect(() =>
                validateSwapRescueFile({
                    ...file,
                    refundDetails: {
                        ...(file.refundDetails as object),
                        timeoutBlockHeight: "soon",
                    },
                }),
            ).toThrow("This swap rescue file is incomplete.");
        });
    });
});
