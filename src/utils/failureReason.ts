import { BTC, SHA256, getAssetLabel } from "../consts/Assets";
import type { DictKey } from "../i18n/i18n";

// SwapSha B3 (D66): a refused swap says why in plain words. The provider
// (the SwapSha backend) starts its reason with a code for each kind of
// refusal before it locks; the provider's own text is shown under the
// explanation, so nothing is hidden.
const explanations: [prefix: string, key: DictKey][] = [
    ["REPLAY_FLAGGED", "failure_replay"],
    ["PROVIDER_GUARD", "failure_provider_coins"],
    ["TIMEOUT_NEAR", "failure_time_limit"],
    ["RESTARTED", "failure_restarted"],
    // Reviewer's follow-up (Dec 19): every refusal says what becomes of
    // the payment
    ["CHAIN_PACE", "failure_chain_pace"],
    ["LOCKUP_UNCONFIRMED", "failure_unconfirmed"],
    // Dec 22: a payment after the 20 minutes the price stands
    ["QUOTE_EXPIRED", "failure_quote_expired"],
    // Dec 23: review finding G, accepted with guards
    ["OPEN_LOCKUPS", "failure_open_lockups"],
    ["TIMEOUT_GAP", "failure_timeout_gap"],
];

/**
 * A provider's failure reason with the coins' names as the page shows them:
 * the backend writes its own symbols, and "BTC blocks" read as the wrong
 * chain to a user (Dec 22).
 */
export const readableReason = (reason: string): string =>
    reason
        .replace(/\bBTC\b/g, getAssetLabel(BTC))
        .replace(/\bSHA256\b/g, getAssetLabel(SHA256));

/** The plain explanation for a provider's failure reason, when there is one */
export const explainFailure = (
    reason: string | undefined,
): DictKey | undefined =>
    explanations.find(([prefix]) => reason?.startsWith(prefix))?.[1];
