import { IoChevronDown } from "solid-icons/io";
import { type Accessor, Show } from "solid-js";

import {
    getAssetChain,
    getAssetDisplaySymbol,
    getAssetName,
} from "../consts/Assets";
import { AssetSelection, type Side } from "../consts/Enums";
import { useCreateContext } from "../context/Create";
import "../style/asset.scss";

const Asset = (props: {
    side: Side;
    signal: Accessor<string>;
    disabled?: boolean;
}) => {
    const openSelect = () => {
        if (props.disabled) {
            return;
        }
        setAssetSelected(props.side);
        setAssetSelection(AssetSelection.Asset);
    };

    const { setAssetSelected, setAssetSelection } = useCreateContext();

    return (
        <button
            type="button"
            disabled={props.disabled}
            class={`asset-wrap${props.disabled ? " no-select" : ""}`}
            onClick={openSelect}>
            <div
                data-testid={`asset-${props.side}`}
                class={`asset asset-${getAssetDisplaySymbol(props.signal())}`}>
                <div class="asset-selection">
                    <span class="icon" />
                    {/* SwapSha (D62): the coin's name with its chain */}
                    <span class="asset-text">
                        <span class="asset-name">
                            {getAssetName(props.signal())}
                        </span>
                        <Show when={getAssetChain(props.signal())}>
                            {(chain) => (
                                <>
                                    {" "}
                                    <span class="asset-chain">({chain()})</span>
                                </>
                            )}
                        </Show>
                    </span>
                    <IoChevronDown class="arrow-down" aria-hidden="true" />
                </div>
            </div>
        </button>
    );
};

export default Asset;
