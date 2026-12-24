import i18n from "../../src/i18n/i18n";
import { explainFailure } from "../../src/utils/failureReason";

// SwapSha B3 (D66): a refused swap says why in plain words

describe("explainFailure", () => {
    test.each([
        [
            "REPLAY_FLAGGED: user lockup abc is replayable onto the BTC chain",
            "failure_replay",
        ],
        [
            "REPLAY_FLAGGED: user lockup abc: SHA256: history too long to check here (D63 limit: 200 transactions)",
            "failure_replay",
        ],
        [
            "PROVIDER_GUARD: cannot prove BTC provider coins are unique: wallet not loaded",
            "failure_provider_coins",
        ],
        [
            "TIMEOUT_NEAR: 2 BTC block(s) left before the swap's timeout",
            "failure_time_limit",
        ],
        [
            "CHAIN_PACE: the last 12 BTC blocks came 1 minutes apart, faster than the 3 this SwapSha allows; swaps wait until the chain is back at its usual pace",
            "failure_chain_pace",
        ],
        [
            "LOCKUP_UNCONFIRMED: BTC lockup abc has 1 of the 2 confirmations needed, and the swap can no longer be locked in time",
            "failure_unconfirmed",
        ],
        [
            "RESTARTED: SwapSha restarted after this payment confirmed and before it locked.",
            "failure_restarted",
        ],
        [
            "QUOTE_EXPIRED: the payment was first seen 6 minute(s) after the 20 minutes this swap's price stands; it is not swapped at that price, refund it and make a new swap",
            "failure_quote_expired",
        ],
        [
            "OPEN_LOCKUPS: locking 60000 more on BTC would hold 120000 for unclaimed swaps, above the operator's largest swap of 100000",
            "failure_open_lockups",
        ],
        [
            "TIMEOUT_GAP: the user's refund opens in 399 SHA256 block(s), and 400 are needed to outlast SwapSha's 16 BTC block(s) left",
            "failure_timeout_gap",
        ],
    ])("%s", (reason, key) => {
        expect(explainFailure(reason)).toEqual(key);
        expect(i18n.en[key as keyof typeof i18n.en]).toBeDefined();
    });

    test.each([
        "locked 47000 is less than expected 52000",
        "onchain HTLC timed out",
        "",
        undefined,
    ])("no explanation for %s: the provider's text stands alone", (reason) => {
        expect(explainFailure(reason)).toBeUndefined();
    });
});
