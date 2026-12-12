import type { Transaction as BtcTransaction } from "@scure/btc-signer";
import {
    broadcastApiTransaction,
    getLockupTransaction,
} from "boltz-swaps/client";
import {
    Explorer,
    type ExplorerUrl,
    SwapType,
    type Url,
} from "boltz-swaps/types";
import { getTransaction } from "boltz-swaps/utxo";
import log from "loglevel";

import { chooseUrl, config } from "../config";
import {
    BTC,
    SHA256,
    type blockChainsAssets,
    refundableAssets,
} from "../consts/Assets";
import { swapStatusSuccess } from "../consts/SwapStatus";
import { decodeAddress, findOutputIndexesByScript } from "./compat";
import { formatError } from "./errors";
import { constructRequestOptions } from "./helper";
import {
    getOwnNodeOutput,
    getOwnNodeTransaction,
    hasOwnNode,
    scanOwnNodeAddress,
} from "./ownNodes";
import type { ChainSwap, SubmarineSwap } from "./swapCreator";

export type UTXO = {
    txid: string;
    vout: number;
};

type SwapUTXO = {
    hex: string;
    id: string;
    timeoutBlockHeight?: number;
};

type MempoolFeeEstimation = Record<
    "fastestFee" | "halfHourFee" | "hourFee" | "economyFee" | "minimumFee",
    number
>;

export const blockTimeMinutes: Record<blockChainsAssets, number> = {
    [BTC]: 10,
    [SHA256]: 10,
};

export const getNetworkName = (asset: string) => {
    switch (asset) {
        case BTC:
            return "BLAKE2b";
        case SHA256:
            return "SHA-256";
        default:
            return "";
    }
};

const handleResponseSuccess = async <T>(response: Response): Promise<T> => {
    const contentType = response.headers.get("content-type");
    if (contentType?.includes("application/json")) {
        return (await response.json()) as T;
    }
    return (await response.text()) as T;
};

const handleResponseError = async (response: Response) => {
    const errorMessage = `HTTP ${response.status} from ${response.url}`;
    try {
        const body = await response.json();
        throw new Error(`${errorMessage}: ${formatError(body)}`);
    } catch {
        throw new Error(errorMessage);
    }
};

/**
 * Sequentially fetches resources from block explorers APIs and returns the response
 */
const fetchBlockExplorer = async <T>(
    asset: string,
    endpoint: string,
    options: RequestInit = {},
): Promise<T> => {
    for (const url of config.assets?.[asset]?.blockExplorerApis ?? []) {
        const { opts, requestTimeout } = constructRequestOptions(options);

        try {
            const basePath = chooseUrl(url);

            const res = await fetch(`${basePath}${endpoint}`, opts);

            if (!res.ok) {
                try {
                    const body = await res.json();
                    log.error(
                        `block explorer fetch ${endpoint} for asset ${asset} failed`,
                        formatError(body),
                    );
                    continue;
                } catch {
                    // If parsing JSON fails, throw a generic error with status text
                    log.error(
                        `block explorer fetch ${endpoint} for asset ${asset} failed`,
                        res.statusText,
                    );
                    continue;
                }
            }

            return await handleResponseSuccess<T>(res);
        } catch (e) {
            log.error(
                `block explorer fetch ${endpoint} for asset ${asset} failed`,
                e,
            );
            continue;
        } finally {
            clearTimeout(requestTimeout);
        }
    }

    throw new Error(
        `all block explorer APIs failed for asset ${asset}, endpoint ${endpoint}`,
    );
};

/**
 * Fetches resources from multiple block explorer APIs in parallel and returns the first successful response
 */
const fetchBlockExplorerParallel = async <T>(
    asset: string,
    endpoint: string,
    options: RequestInit = {},
): Promise<T> => {
    const urls = config.assets?.[asset]?.blockExplorerApis ?? [];

    try {
        const parallelPromises = urls.map(async (url) => {
            const { opts, requestTimeout } = constructRequestOptions(options);
            try {
                const basePath = chooseUrl(url);

                const res = await fetch(`${basePath}${endpoint}`, opts);

                if (!res.ok) {
                    await handleResponseError(res);
                }

                return res;
            } finally {
                clearTimeout(requestTimeout);
            }
        });

        const response = await Promise.any(parallelPromises);

        return await handleResponseSuccess<T>(response);
    } catch (err) {
        if (err instanceof AggregateError) {
            err.errors.forEach((e, i) => {
                log.error(
                    `fetch to external explorer ${chooseUrl(urls[i])} failed: ${e}`,
                );
            });
        }
        throw new Error(`all external fetch attempts to ${endpoint} failed`, {
            cause: err,
        });
    }
};

const getAddressUTXOs = async (asset: string, address: string) => {
    return await fetchBlockExplorer<UTXO[]>(asset, `/address/${address}/utxo`);
};

const getRawTransaction = async (asset: string, txid: string) => {
    return await fetchBlockExplorer<string>(asset, `/tx/${txid}/hex`);
};

export const getBlockTipHeight = async (asset: string) => {
    const height = await fetchBlockExplorer<string>(
        asset,
        "/blocks/tip/height",
    );

    if (!Number.isFinite(Number(height))) {
        throw new Error(
            `invalid block tip height for asset ${asset}: ${height}`,
        );
    }

    return height;
};

export const getTransactionOutSpend = async (
    asset: string,
    txid: string,
    vout: number,
) => {
    return await fetchBlockExplorer<{ spent: boolean; txid?: string }>(
        asset,
        `/tx/${txid}/outspend/${vout}`,
    );
};

export const broadcastToExplorer = async (
    asset: string,
    txHex: string,
): Promise<{ id: string }> => {
    const txId = await fetchBlockExplorerParallel<string>(asset, "/tx", {
        method: "POST",
        body: txHex,
    });

    return { id: txId };
};

export const broadcastTransaction = async (
    asset: string,
    txHex: string,
): Promise<{ id: string }> => {
    const results = await Promise.allSettled([
        broadcastApiTransaction(asset, txHex),
        broadcastToExplorer(asset, txHex),
    ]);
    const successfulResult = results.find(
        (result) => result.status === "fulfilled",
    );
    if (successfulResult) {
        return (successfulResult as PromiseFulfilledResult<{ id: string }>)
            .value;
    }

    throw (results[0] as PromiseRejectedResult).reason;
};

/**
 * SwapSha B4 (D36 item 2, D67): the user's lockup, as the install's own node
 * sees it. The SHA-256 node is pruned and has no transaction index, so it
 * cannot list an address's transactions; what it always knows is whether a
 * named output is unspent. So the provider names the lockup transaction and
 * the node judges it: the page works the ID out from the bytes it was given
 * and asks its node whether an output of that transaction still pays the
 * lockup address, unspent (the mempool counts: a lockup can be refunded
 * with the provider's help before it confirms). The provider's word decides
 * nothing: a transaction it made up is simply not on the node.
 *
 * When the provider does not answer at all, the node's UTXO set is scanned
 * for the address instead: minutes on mainnet, one scan at a time, so not
 * for a swap that has completed. When the provider answers that it knows no
 * lockup for the swap, the page does not scan on its own: every swap that
 * was never paid would cost a scan each time it is listed. Finding a lockup
 * a provider denies is for the standalone tool of step B5 (D36 item 3). A
 * second payment to the same address is likewise found by a scan only.
 *
 * Throws an OwnNodeError when the node cannot say; the callers then fall
 * back to the provider's transaction for a refund attempt, which asks
 * nobody to trust anything: a refund of a made-up lockup is just invalid.
 */
const getSwapUTXOsFromOwnNode = async (
    swap: ChainSwap | SubmarineSwap,
    address: string,
    timeoutBlockHeight: number,
): Promise<SwapUTXO[]> => {
    const asset = swap.assetSend;
    const script = decodeAddress(asset, address).script;

    let lockup: { id: string; hex: string } | undefined;
    let providerGone = false;
    try {
        lockup = await getLockupTransaction(swap.id, swap.type);
    } catch (e) {
        // The API client throws an Error when the provider did not answer,
        // and the provider's own words when it did
        providerGone = e instanceof Error;
        log.debug(
            `no lockup transaction from the provider for swap ${swap.id}: ${formatError(e)}`,
        );
    }

    // Named by its ID alone: the bytes from the own node, if it has them
    const named =
        lockup === undefined
            ? undefined
            : lockup.hex !== ""
              ? lockup.hex
              : await getOwnNodeTransaction(asset, lockup.id);

    if (named !== undefined) {
        const transaction = getTransaction().fromHex(named) as BtcTransaction;
        for (const vout of findOutputIndexesByScript(transaction, script)) {
            const output = await getOwnNodeOutput(
                asset,
                transaction.id,
                vout,
                true,
            );
            if (output !== undefined) {
                return [{ id: transaction.id, hex: named, timeoutBlockHeight }];
            }
        }
        return [];
    }

    if (
        !providerGone ||
        (swap.status !== undefined &&
            Object.values(swapStatusSuccess).includes(swap.status))
    ) {
        return [];
    }

    const found: SwapUTXO[] = [];
    for (const utxo of await scanOwnNodeAddress(asset, address)) {
        if (found.some((tx) => tx.id === utxo.txid)) {
            continue;
        }
        const hex = await getOwnNodeTransaction(
            asset,
            utxo.txid,
            utxo.status.block_height,
        );
        if (hex === undefined) {
            log.warn(
                `own node holds an output for swap ${swap.id} but not its transaction`,
            );
            continue;
        }
        found.push({ id: utxo.txid, hex, timeoutBlockHeight });
    }
    return found;
};

export const getSwapUTXOs = async (
    swap: ChainSwap | SubmarineSwap,
): Promise<SwapUTXO[]> => {
    const address =
        swap.type === SwapType.Chain
            ? (swap as ChainSwap).lockupDetails.lockupAddress
            : (swap as SubmarineSwap).address;

    if (hasOwnNode(swap.assetSend)) {
        return await getSwapUTXOsFromOwnNode(
            swap,
            address,
            swap.type === SwapType.Chain
                ? (swap as ChainSwap).lockupDetails.timeoutBlockHeight
                : (swap as SubmarineSwap).timeoutBlockHeight,
        );
    }

    const utxos = await getAddressUTXOs(swap.assetSend, address);

    const rawTxs: { hex: string; id: string }[] = [];

    for (const utxo of utxos) {
        const rawTx = await getRawTransaction(swap.assetSend, utxo.txid);
        rawTxs.push({ hex: rawTx, id: utxo.txid });
    }

    return rawTxs.map((rawTx) => {
        if (refundableAssets.includes(swap.assetSend)) {
            return {
                id: rawTx.id,
                hex: rawTx.hex,
                // Important to know if the swap has timed out or not
                timeoutBlockHeight:
                    swap.type === SwapType.Chain
                        ? (swap as ChainSwap).lockupDetails.timeoutBlockHeight
                        : (swap as SubmarineSwap).timeoutBlockHeight,
            };
        }

        return { hex: rawTx.hex, id: rawTx.id };
    });
};

const getEsploraFeeEstimations = async (apiEndpoint: Url) => {
    const { opts, requestTimeout } = constructRequestOptions();
    try {
        const res = await fetch(
            `${chooseUrl(apiEndpoint)}/fee-estimates`,
            opts,
        );

        if (!res.ok) {
            await handleResponseError(res);
        }

        return ((await res.json()) as Record<string, number>)[3];
    } finally {
        clearTimeout(requestTimeout);
    }
};

const getMempoolFeeEstimations = async (mempoolApi: Url) => {
    const { opts, requestTimeout } = constructRequestOptions();
    try {
        const res = await fetch(
            `${chooseUrl(mempoolApi)}/v1/fees/recommended`,
            opts,
        );

        if (!res.ok) {
            await handleResponseError(res);
        }

        return ((await res.json()) as MempoolFeeEstimation).halfHourFee;
    } finally {
        clearTimeout(requestTimeout);
    }
};

export const getFeeEstimations = async (url: ExplorerUrl) => {
    switch (url.id) {
        case Explorer.Mempool:
            return await getMempoolFeeEstimations(url);
        case Explorer.Esplora:
            return await getEsploraFeeEstimations(url);
        default:
            // Only reachable with an explorer type from outside the config
            throw new Error(`unknown explorer type: ${String(url.id)}`);
    }
};
