import type Pair from "./Pair";

export const shouldPreserveOnchainAddress = (
    currentPair: Pair,
    nextPair: Pair,
) => nextPair.toAsset === currentPair.toAsset;
