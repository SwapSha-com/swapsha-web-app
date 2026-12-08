import type { Swap } from "../../components/SwapList";
import type { RescueAction } from "../../utils/rescue";

// SwapSha: recovery uses the rescue key only. Upstream's wallet method and its
// Ethereum log scans and gas-abstraction sweeps are gone (D52).
export enum RecoveryMethod {
    Key = "key",
}

export enum RescueResultSource {
    Restore = "restore",
}

export enum BtcSearchState {
    Idle = "idle",
    Loading = "loading",
    Ready = "ready",
    Errored = "errored",
}

export type RecoveryAction = RescueAction.Claim | RescueAction.Refund;

export type RecoveryOption = {
    asset: string;
    className: string;
    actions: RecoveryAction[];
    methods: RecoveryMethod[];
};

export type UnifiedRescueResult = {
    source: RescueResultSource.Restore;
    key: string;
    action: RescueAction;
    actionable: boolean;
    sortValue: number;
    swap: Swap;
};
