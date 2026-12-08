import { IoKey } from "solid-icons/io";
import { For } from "solid-js";

import { BTC, LN, SHA256, getAssetDisplaySymbol } from "../../consts/Assets";
import type { tFn } from "../../context/Global";
import { RescueAction } from "../../utils/rescue";
import { RecoveryMethod, type RecoveryOption } from "./types";

// SwapSha: the rescue key recovers Lightning, BTC (BLAKE2b) and Spamcoin
// (SHA-256) swaps.
export const recoveryOptions: RecoveryOption[] = [
    {
        asset: LN,
        className: "asset-LN",
        actions: [RescueAction.Refund, RescueAction.Claim],
        methods: [RecoveryMethod.Key],
    },
    {
        asset: BTC,
        className: "asset-BTC",
        actions: [RescueAction.Refund, RescueAction.Claim],
        methods: [RecoveryMethod.Key],
    },
    {
        asset: SHA256,
        className: "asset-Spamcoin",
        actions: [RescueAction.Refund, RescueAction.Claim],
        methods: [RecoveryMethod.Key],
    },
];

export const missingMethodsTitle = (
    methods: RecoveryMethod[],
    activeMethods: RecoveryMethod[],
    t: tFn,
) => {
    const missing = methods.filter((method) => !activeMethods.includes(method));

    if (missing.length === 0) {
        return undefined;
    }

    return t("rescue_external_requires_rescue_key");
};

const RequirementIcon = (props: { active: boolean }) => (
    <IoKey
        class="rescue-external-requirement-icon"
        data-active={props.active ? "true" : "false"}
        aria-label="Rescue key required"
    />
);

const AssetIcon = (props: RecoveryOption) => (
    <span class={`asset ${props.className}`}>
        <span class="icon" />
    </span>
);

export const RecoveryChip = (
    props: RecoveryOption & {
        active: boolean;
        activeMethods: RecoveryMethod[];
        tooltip?: string;
        t: tFn;
    },
) => (
    <div
        class="rescue-external-chip"
        data-active={props.active ? "true" : "false"}
        data-size="sm"
        data-tooltip={props.tooltip}>
        <AssetIcon {...props} />
        <strong>{getAssetDisplaySymbol(props.asset)}</strong>
        <span class="rescue-external-chip-requirements">
            <For each={props.methods}>
                {(method) => (
                    <RequirementIcon
                        active={props.activeMethods.includes(method)}
                    />
                )}
            </For>
        </span>
    </div>
);
