import { SwapType } from "boltz-swaps/types";
import { type Accessor, Show } from "solid-js";

import {
    type SomeSwap,
    getRelevantAssetForSwap,
    getSwapAddress,
} from "../utils/swapCreator";
import BlockExplorer, { BlockExplorerTargetKind } from "./BlockExplorer";

// SwapSha: links only show when the asset has a block explorer configured.
// Upstream's Ethereum, bridge and Liquid variants are gone (D52).
const ChainSwapLink = (props: { swap: Accessor<SomeSwap> }) => {
    const hasBeenClaimed = () => props.swap().claimTx !== undefined;

    return (
        <BlockExplorer
            asset={
                hasBeenClaimed()
                    ? props.swap().assetReceive
                    : props.swap().assetSend
            }
            kind={
                hasBeenClaimed()
                    ? BlockExplorerTargetKind.Tx
                    : BlockExplorerTargetKind.Address
            }
            id={
                hasBeenClaimed()
                    ? props.swap().claimTx!
                    : getSwapAddress(props.swap())
            }
        />
    );
};

const BlockExplorerLinkInner = (props: {
    swap: Accessor<SomeSwap>;
    swapStatus: Accessor<string>;
}) => (
    <Show
        when={props.swap().type !== SwapType.Chain}
        fallback={<ChainSwapLink swap={props.swap} />}>
        {/* Refund transactions are handled in SwapRefunded */}
        <Show
            when={
                getRelevantAssetForSwap(props.swap()) &&
                props.swapStatus() !== null &&
                props.swapStatus() !== "invoice.set" &&
                props.swapStatus() !== "swap.created"
            }>
            <BlockExplorer
                asset={getRelevantAssetForSwap(props.swap())}
                kind={
                    props.swap().claimTx !== undefined
                        ? BlockExplorerTargetKind.Tx
                        : BlockExplorerTargetKind.Address
                }
                id={
                    props.swap().claimTx !== undefined
                        ? props.swap().claimTx!
                        : getSwapAddress(props.swap())
                }
            />
        </Show>
    </Show>
);

const BlockExplorerLink = (props: {
    swap: Accessor<SomeSwap | null>;
    swapStatus: Accessor<string>;
}) => {
    return (
        <Show when={props.swap()}>
            {(swap) => (
                <BlockExplorerLinkInner
                    swap={swap}
                    swapStatus={props.swapStatus}
                />
            )}
        </Show>
    );
};

export default BlockExplorerLink;
