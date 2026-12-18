import { createSignal } from "solid-js";

import type { SwapsClosedWhy } from "./marketRate";

// SwapSha (Dec 18): what the alert bar last learned from the provider, for
// the swap button to read: while no new swap can be made, the button says
// so and cannot be pressed, so nobody fills a swap in only to be refused.
const [swapsClosed, setSwapsClosed] = createSignal<
    SwapsClosedWhy | undefined
>();

export { swapsClosed, setSwapsClosed };
