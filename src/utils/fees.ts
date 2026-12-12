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

    throw new Error(
        `could not get fee estimations from the own node for ${asset}`,
    );
};

const addFloor = (asset: string, fee: number) => {
    const floor = feeFloors[asset as keyof typeof feeFloors];
    if (floor) {
        return Math.max(floor, fee);
    }

    return fee;
};

/** B4: the most the page takes from a provider's estimate, sat/vB */
export const maxProviderFee = 50;

// SwapSha B4 (D36 item 2, D67): the fee rate of a refund comes from the
// install's own node first. The client service gives the higher of the
// node's estimate and what the last blocks took (D60: on Dec 9 a node's
// estimate gave 1.1 sat/vB while blocks took 3 and up). The provider's
// estimate is used only where no own node is set up or it cannot say, so a
// refund is not held up; it is advice, not chain data, and is capped so a
// provider cannot have the page burn a refund in fees. The floor applies to
// both.
export const getFeeEstimationsFailover = async (asset: string) => {
    if ((config.assets?.[asset]?.blockExplorerApis ?? []).length > 0) {
        try {
            return await getExplorerFeeEstimations(asset);
        } catch (e) {
            log.warn(
                `failed to get a fee rate from the own node for ${asset}: ${formatError(e)}`,
            );
        }
    }

    try {
        const feeEstimations = await getFeeEstimations();
        if (typeof feeEstimations[asset] !== "number") {
            throw new Error(`no estimate for ${asset}`);
        }
        return Math.min(addFloor(asset, feeEstimations[asset]), maxProviderFee);
    } catch (e) {
        throw new Error(
            `could not get a fee rate for ${asset}: ${formatError(e)}`,
            { cause: e },
        );
    }
};
