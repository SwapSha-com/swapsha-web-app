import { SwapType } from "boltz-swaps/types";

// SwapSha B5 (blueprint D68): the shape of a swap's rescue file and the
// reading of one. On its own on purpose: nothing here touches the page's
// configuration or the browser, so the offline rescue page (src/rescue) can
// read a file with the same code that the swap page wrote it with.

export const swapRescueFileKind = "swapsha-swap-rescue";
export const swapRescueFileVersion = 1;

export type SwapRescueLeaf = { version: number; output: string };

export type SwapRescueTree = {
    claimLeaf: SwapRescueLeaf;
    refundLeaf: SwapRescueLeaf;
};

export type SwapRescueLeg = {
    tree: SwapRescueTree;
    /** The key's index under the rescue key */
    keyIndex: number;
    lockupAddress: string;
    serverPublicKey: string;
    timeoutBlockHeight: number;
    amount: number;
};

export type SwapRescueFile = {
    kind: typeof swapRescueFileKind;
    version: typeof swapRescueFileVersion;
    network: string;
    id: string;
    type: SwapType.Chain;
    /** Seconds */
    createdAt: number;
    from: string;
    to: string;
    /** Hex; the preimage itself comes from the rescue key */
    preimageHash: string;
    /** Where the swap was to pay out */
    claimAddress: string;
    /** The user's own lockup, to refund after its timeout */
    refundDetails: SwapRescueLeg;
    /** The provider's lockup, to claim with the preimage */
    claimDetails: SwapRescueLeg;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

const validLeg = (value: unknown): value is SwapRescueLeg =>
    isObject(value) &&
    isObject(value.tree) &&
    Number.isInteger(value.keyIndex) &&
    typeof value.lockupAddress === "string" &&
    typeof value.serverPublicKey === "string" &&
    Number.isInteger(value.timeoutBlockHeight) &&
    Number.isInteger(value.amount);

/** Reads a swap rescue file; throws an Error that says what is wrong */
export const validateSwapRescueFile = (data: unknown): SwapRescueFile => {
    if (!isObject(data) || data.kind !== swapRescueFileKind) {
        throw new Error("This is not a SwapSha swap rescue file.");
    }
    if (data.version !== swapRescueFileVersion) {
        throw new Error(
            `This swap rescue file has version ${String(data.version)}; this page reads version ${swapRescueFileVersion}.`,
        );
    }
    if (
        typeof data.id !== "string" ||
        data.type !== SwapType.Chain ||
        typeof data.network !== "string" ||
        typeof data.from !== "string" ||
        typeof data.to !== "string" ||
        typeof data.preimageHash !== "string" ||
        !validLeg(data.refundDetails) ||
        !validLeg(data.claimDetails)
    ) {
        throw new Error("This swap rescue file is incomplete.");
    }
    return data as SwapRescueFile;
};
