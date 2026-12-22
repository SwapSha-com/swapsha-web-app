import { SwapType } from "boltz-swaps/types";
import { type Accessor, createEffect, createSignal, onCleanup } from "solid-js";

import { getOwnNodeOutput, hasOwnNode } from "./ownNodes";
import type { SomeSwap } from "./swapCreator";

// A tester, Dec 22: the page said "You successfully received" as soon as it
// had sent the claim, a quarter of an hour before the coins showed in his
// wallet. For a chain swap the page now watches its claim on the own node
// and says "received" at the first confirmation.

export const claimArrivalPollMs = 15_000;

/**
 * True once a chain swap's claim has a confirmation on the own node of the
 * receiving chain. Also true where it cannot be watched (no own node set
 * up), and once the claim's output was seen and is gone again: then the
 * coins have been moved on, which only their owner can do.
 */
export const createClaimArrival = (
    swap: Accessor<SomeSwap | null>,
): Accessor<boolean> => {
    const [arrived, setArrived] = createSignal(false);

    createEffect(() => {
        const current = swap();
        if (
            current === null ||
            current.type !== SwapType.Chain ||
            current.claimTx === undefined
        ) {
            setArrived(false);
            return;
        }
        const asset = current.assetReceive;
        const claimTx = current.claimTx;
        if (!hasOwnNode(asset)) {
            setArrived(true);
            return;
        }

        let seen = false;
        let stopped = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const look = async () => {
            try {
                const output = await getOwnNodeOutput(asset, claimTx, 0, true);
                if (stopped) {
                    return;
                }
                if (output !== undefined) {
                    seen = true;
                }
                if (
                    (output !== undefined && output.confirmations >= 1) ||
                    (output === undefined && seen)
                ) {
                    setArrived(true);
                    return;
                }
            } catch {
                // The node did not answer: look again
            }
            if (!stopped) {
                timer = setTimeout(() => void look(), claimArrivalPollMs);
            }
        };
        void look();

        onCleanup(() => {
            stopped = true;
            if (timer !== undefined) {
                clearTimeout(timer);
            }
        });
    });

    return arrived;
};
