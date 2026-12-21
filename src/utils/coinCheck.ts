// SwapSha D78 (the operator, Dec 17): the check of Spamcoin before a swap is
// made.
//
// Before it locks, the provider checks that the coin a user pays with cannot
// be spent again on the other chain (D18), within a budget (D63). Spamcoin
// that came out of an exchange usually fails, and until now the user found
// out only after paying. Here the page asks the provider to run that same
// check on the coins at an address first (swapsha-backend
// lib/blake2b/CoinCheck.ts), and says what to do about coins that fail.
//
// Nothing here reaches the network by itself: the page passes in the
// function that asks, so this file is plain logic.

/** Where the page shows the check */
export const checkCoinsPath = "/check-coins";

export type CoinCheckWhy =
    "shared" | "too-long" | "busy" | "not-found" | "error";

export type CoinCheckState =
    | { state: "checking"; transactions: number; waiting: number }
    | { state: "proven"; reason: string }
    | { state: "unproven"; why: CoinCheckWhy; reason: string };

export type CoinCheckResult = Exclude<CoinCheckState, { state: "checking" }>;

/** An unspent output at the address, as the own node's scan gives it */
export type Coin = { txid: string; vout: number; value: number };

export type CheckedCoin = Coin & { result: CoinCheckResult };

/**
 * Asks the provider about one coin. Undefined: the provider has too many
 * checks waiting, ask again later.
 */
export type AskCoin = (
    txid: string,
    vout: number,
) => Promise<CoinCheckState | undefined>;

/** Coins checked per address, largest first; a wallet's dust is left out */
export const maxCoins = 10;
export const coinPollMs = 3_000;
/** How long the page waits for one coin; the provider ends a check sooner */
export const coinWaitMs = 10 * 60_000;

const sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

export const checkCoin = async (
    ask: AskCoin,
    coin: Coin,
    onState: (state: CoinCheckState) => void = () => undefined,
    wait: (ms: number) => Promise<void> = sleep,
    now: () => number = Date.now,
): Promise<CoinCheckResult> => {
    const deadline = now() + coinWaitMs;
    for (;;) {
        const state = await ask(coin.txid, coin.vout);
        if (state !== undefined) {
            if (state.state !== "checking") {
                return state;
            }
            onState(state);
        }
        if (now() > deadline) {
            return {
                state: "unproven",
                why: "busy",
                reason: "the check took too long",
            };
        }
        await wait(coinPollMs);
    }
};

export type CoinsChecked = {
    coins: CheckedCoin[];
    /** Coins at the address that were not checked (more than maxCoins) */
    skipped: number;
};

/** Checks the address's coins one after another, largest first */
export const checkCoins = async (
    ask: AskCoin,
    found: Coin[],
    onProgress: (
        done: number,
        of: number,
        state?: CoinCheckState,
    ) => void = () => undefined,
    wait?: (ms: number) => Promise<void>,
    now?: () => number,
): Promise<CoinsChecked> => {
    const ordered = [...found].sort((a, b) => b.value - a.value);
    const chosen = ordered.slice(0, maxCoins);
    const coins: CheckedCoin[] = [];
    for (const coin of chosen) {
        onProgress(coins.length, chosen.length);
        const result = await checkCoin(
            ask,
            coin,
            (state) => onProgress(coins.length, chosen.length, state),
            wait,
            now,
        );
        coins.push({ ...coin, result });
    }
    onProgress(coins.length, chosen.length);
    return { coins, skipped: ordered.length - chosen.length };
};

/**
 * What the checks add up to for someone about to pay from this address:
 * - "all": every coin is proven, a payment from here passes
 * - "some": the wallet may pay with a coin that fails
 * - "none": a payment from here is turned down
 * - "empty": no confirmed coin is at the address
 */
export type CoinVerdict = "all" | "some" | "none" | "empty";

export const verdictOf = ({ coins, skipped }: CoinsChecked): CoinVerdict => {
    if (coins.length === 0) {
        return "empty";
    }
    const proven = coins.filter((c) => c.result.state === "proven").length;
    if (proven === 0) {
        return "none";
    }
    // A coin that was not checked may be one that fails
    return proven === coins.length && skipped === 0 ? "all" : "some";
};

/** Whether a check that did not prove a coin is worth making again as it is */
export const worthAgain = (result: CoinCheckResult): boolean =>
    result.state === "unproven" &&
    (result.why === "busy" || result.why === "error");

/** Letters and digits only: what an address of either chain looks like */
export const looksLikeAddress = (text: string): boolean =>
    /^[a-zA-Z0-9]{14,100}$/.test(text);
