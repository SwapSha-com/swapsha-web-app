import type { Pairs } from "boltz-swaps/client";

import { Side } from "../consts/Enums";
import Pair from "./Pair";

// SwapSha (D28): the provider offers Spamcoin and BTC both ways on-chain,
// Spamcoin to BTC Lightning (type 1) and BTC Lightning to Spamcoin (type 2).
// When picking an asset leaves a pair the provider does not offer, such as
// BTC Lightning to BTC on-chain, the other side moves to the first asset, in
// display order, that makes a pair it does offer. With no pairs loaded, or no
// such asset, the pick stays as it is and the page says the pair is invalid.
export const findRoutablePair = (
    pairs: Pairs | undefined,
    picked: Pair,
    side: Side,
    candidates: readonly string[],
): Pair => {
    if (picked.isRoutable) {
        return picked;
    }

    const kept = side === Side.Send ? picked.fromAsset : picked.toAsset;
    for (const other of candidates) {
        if (other === kept) {
            continue;
        }

        const alternative =
            side === Side.Send
                ? new Pair(pairs, kept, other)
                : new Pair(pairs, other, kept);
        if (alternative.isRoutable) {
            return alternative;
        }
    }

    return picked;
};
