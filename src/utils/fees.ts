import { getFeeEstimations } from "boltz-swaps/client";
import { Explorer } from "boltz-swaps/types";
import log from "loglevel";

import { config } from "../config";
import { BTC, SHA256 } from "../consts/Assets";
import { getFeeEstimations as getFeeEstimationsFromExplorer } from "./blockchain";
import { formatError } from "./errors";

// HTLCs are time sensitive, so we need to add a floor to the fee estimations
const feeFloors = {
    [BTC]: 2,
    [SHA256]: 2,
};

const blockExplorerFeePriority = [Explorer.Mempool, Explorer.Esplora];

const priorityOfBlockExplorer = (id: Explorer) => {
    const idx = blockExplorerFeePriority.indexOf(id);
    return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
};

const getExplorerFeeEstimations = async (asset: string) => {
    const apis = config.assets?.[asset]?.blockExplorerApis ?? [];
    for (const api of [...apis].sort(
        (a, b) => priorityOfBlockExplorer(a.id) - priorityOfBlockExplorer(b.id),
    )) {
        log.debug(`trying to get ${asset} fee estimations from ${api.id}`);

        try {
            const feeEstimation = await getFeeEstimationsFromExplorer(api);
            if (typeof feeEstimation !== "number") {
                throw new Error(`invalid response`);
            }

            return addFloor(asset, feeEstimation);
        } catch (e) {
            log.warn(
                `failed to get fee estimations via ${api.id} API for ${asset}: ${formatError(e)}`,
            );
        }
    }

    throw new Error(`could not get fallback fee estimations for ${asset}`);
};

const addFloor = (asset: string, fee: number) => {
    const floor = feeFloors[asset as keyof typeof feeFloors];
    if (floor) {
        return Math.max(floor, fee);
    }

    return fee;
};

// SwapSha (D60): the floor applies to the provider's estimate too. On Dec 9
// the provider's node estimate gave 1.1 sat/vB while blocks took 3 and up.
export const getFeeEstimationsFailover = async (asset: string) => {
    try {
        const feeEstimations = await getFeeEstimations();
        if (typeof feeEstimations[asset] !== "number") {
            throw new Error(`no estimate for ${asset}`);
        }
        return addFloor(asset, feeEstimations[asset]);
    } catch (e) {
        log.warn(
            `failed to get fee estimations via the provider API for ${asset}: ${formatError(e)}`,
        );
    }

    return await getExplorerFeeEstimations(asset);
};
