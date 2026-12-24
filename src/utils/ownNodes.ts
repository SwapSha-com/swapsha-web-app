import log from "loglevel";

import { chooseUrl, config } from "../config";
import { constructRequestOptions } from "./helper";

// SwapSha B4 (blueprint D36 item 2, D51, D67): the page asks the install's
// own two nodes what is true on the chains, through the client service the
// package serves under /chain/ (swapsha-backend lib/client). The provider's
// API is not asked for chain data.
//
// The operator's choice (Dec 12, D67): when a node cannot be reached or is not
// in sync, the page stops and waits. So nothing here falls back to the
// provider: a failure is an OwnNodeError, whose message names the node.

/** The own node could not say; the message is written for the user */
export class OwnNodeError extends Error {
    constructor(
        message: string,
        public readonly status: number,
        /**
         * sat/vB: the least the node takes a transaction at, when it answered
         * but has no fee rate to give (third review, P4)
         */
        public readonly minimumFeeRate?: number,
    ) {
        super(message);
    }
}

export type OwnNodeOutput = {
    txid: string;
    vout: number;
    /** sats */
    value: number;
    /** hex */
    scriptPubKey: string;
    confirmations: number;
    height: number | null;
};

export type OwnNodeUtxo = {
    txid: string;
    vout: number;
    value: number;
    status: { confirmed: boolean; block_height: number };
};

/** How often a running scan of the node's UTXO set is asked about */
export const scanPollMs = 5_000;
/** How long the page waits for one scan */
export const scanWaitMs = 20 * 60_000;

/** The client service's address for a coin's chain, if one is set up */
export const ownNodeUrl = (asset: string): string | undefined => {
    const api = config.assets?.[asset]?.blockExplorerApis?.[0];
    return api === undefined ? undefined : chooseUrl(api);
};

export const hasOwnNode = (asset: string): boolean =>
    ownNodeUrl(asset) !== undefined;

const serviceDown =
    "This SwapSha install's node service is not answering. The page waits for it.";

const request = async (
    asset: string,
    path: string,
    send?: { method: "POST"; body: string },
): Promise<{ status: number; body: unknown }> => {
    const base = ownNodeUrl(asset);
    if (base === undefined) {
        throw new OwnNodeError(`No node is set up for ${asset}.`, 0);
    }

    const { opts, requestTimeout } = constructRequestOptions(send);
    let res: Response;
    let raw: string;
    try {
        res = await fetch(`${base}${path}`, opts);
        raw = await res.text();
    } catch (e) {
        log.warn(`own node request for ${asset} failed:`, e);
        throw new OwnNodeError(serviceDown, 0);
    } finally {
        clearTimeout(requestTimeout);
    }

    // Heights and transactions come as plain text, the rest as JSON
    let body: unknown = raw;
    if (res.headers.get("content-type")?.includes("application/json")) {
        try {
            body = JSON.parse(raw);
        } catch {
            // not from the client service: left as text
        }
    }
    return { status: res.status, body };
};

const failure = (status: number, body: unknown): OwnNodeError => {
    const message =
        typeof body === "object" &&
        body !== null &&
        typeof (body as { error?: unknown }).error === "string"
            ? (body as { error: string }).error
            : serviceDown;
    const minimum =
        typeof body === "object" && body !== null
            ? (body as { minimum?: unknown }).minimum
            : undefined;
    return new OwnNodeError(
        message,
        status,
        typeof minimum === "number" && Number.isFinite(minimum) && minimum > 0
            ? minimum
            : undefined,
    );
};

/** The chain's height on the own node. Throws while the node is not in sync. */
export const getOwnNodeHeight = async (asset: string): Promise<number> => {
    const { status, body } = await request(asset, "/blocks/tip/height");
    const height = Number(body);
    if (status !== 200 || !Number.isInteger(height)) {
        throw failure(status, body);
    }
    return height;
};

/**
 * An unspent output as the own node sees it, or undefined when the node has
 * none by that name (not there yet, or spent). Confirmed outputs only,
 * unless `mempool` is set.
 */
export const getOwnNodeOutput = async (
    asset: string,
    txid: string,
    vout: number,
    mempool = false,
): Promise<OwnNodeOutput | undefined> => {
    const { status, body } = await request(
        asset,
        `/tx/${txid}/out/${vout}${mempool ? "?mempool=1" : ""}`,
    );
    if (status === 404) {
        return undefined;
    }
    if (status !== 200 || typeof body !== "object" || body === null) {
        throw failure(status, body);
    }
    return body as OwnNodeOutput;
};

/**
 * A raw transaction from the own node, or undefined when it cannot look it
 * up. A node without a transaction index needs the block's height.
 */
export const getOwnNodeTransaction = async (
    asset: string,
    txid: string,
    height?: number,
): Promise<string | undefined> => {
    const { status, body } = await request(
        asset,
        `/tx/${txid}/hex${height === undefined ? "" : `?height=${height}`}`,
    );
    if (status === 404) {
        return undefined;
    }
    if (status !== 200 || typeof body !== "string") {
        throw failure(status, body);
    }
    return body;
};

const scansRunning = new Map<string, Promise<unknown>>();

/**
 * The unspent outputs of an address, found by a scan of the own node's UTXO
 * set: minutes on mainnet, one at a time per node. The page runs its scans
 * of a chain one after another, so it never fills the node's queue itself.
 */
export const scanOwnNodeAddress = (
    asset: string,
    address: string,
    wait: (ms: number) => Promise<void> = (ms) =>
        new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<OwnNodeUtxo[]> => {
    const scan = async () => {
        const deadline = Date.now() + scanWaitMs;
        for (;;) {
            const { status, body } = await request(
                asset,
                `/address/${address}/utxo`,
            );
            if (status === 200 && Array.isArray(body)) {
                return body as OwnNodeUtxo[];
            }
            // 202: the scan is running; 429: the node's queue is full
            if (status !== 202 && status !== 429) {
                throw failure(status, body);
            }
            if (Date.now() > deadline) {
                throw new OwnNodeError(
                    "The scan of your node took too long. Try again.",
                    status,
                );
            }
            await wait(scanPollMs);
        }
    };

    const before = scansRunning.get(asset) ?? Promise.resolve();
    const mine = before.catch(() => undefined).then(scan);
    scansRunning.set(asset, mine);
    return mine;
};

/**
 * What a transaction has to pay on the own node's chain at the moment, in
 * sat/vB (the client service gives one rate for every target, D60).
 */
export const getOwnNodeFeeRate = async (asset: string): Promise<number> => {
    const { status, body } = await request(asset, "/fee-estimates");
    const rate =
        typeof body === "object" && body !== null
            ? Number((body as Record<string, unknown>)["2"])
            : Number.NaN;
    if (status !== 200 || !Number.isFinite(rate) || rate <= 0) {
        throw failure(status, body);
    }
    return rate;
};

/**
 * Gives a signed transaction to the own node, which passes it on; the
 * transaction's id. When the node turns it down, the error's message is the
 * node's own reason ("non-final", a failed script check and so on).
 */
export const sendOwnNodeTransaction = async (
    asset: string,
    transactionHex: string,
): Promise<string> => {
    const { status, body } = await request(asset, "/tx", {
        method: "POST",
        body: transactionHex,
    });
    if (
        status !== 200 ||
        typeof body !== "string" ||
        !/^[0-9a-f]{64}$/i.test(body.trim())
    ) {
        throw failure(status, body);
    }
    return body.trim();
};
