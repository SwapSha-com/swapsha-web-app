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
            "RESTARTED: SwapSha restarted after this payment confirmed and before it locked.",
            "failure_restarted",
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
