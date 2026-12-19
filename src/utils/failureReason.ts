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
];

/** The plain explanation for a provider's failure reason, when there is one */
export const explainFailure = (
    reason: string | undefined,
): DictKey | undefined =>
    explanations.find(([prefix]) => reason?.startsWith(prefix))?.[1];
