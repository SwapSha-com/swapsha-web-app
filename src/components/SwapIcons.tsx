import type { RestorableSwap } from "boltz-swaps/client";
import { VsArrowSmallRight } from "solid-icons/vs";

import { getAssetDisplaySymbol, getAssetLabel } from "../consts/Assets";
import { useGlobalContext } from "../context/Global";
import "../style/asset.scss";
import {
    type SomeSwap,
    type SwapAssetRoute,
    getFinalAssetReceive,
    getFinalAssetSend,
} from "../utils/swapCreator";

export const SwapListAssetIcon = (props: { asset: string }) => (
    <span
        class={`asset asset-${getAssetDisplaySymbol(props.asset)}`}
        data-asset={getAssetDisplaySymbol(props.asset)}>
        <span class="icon" />
    </span>
);

export type SwapIconAssets = {
    send: string;
    receive: string;
};

export const getSwapIconAssets = (swap: SomeSwap): SwapIconAssets => ({
    send: getFinalAssetSend(swap, true),
    receive: getFinalAssetReceive(swap, true),
});

export const getRestoredSwapIconAssets = (
    swap: RestorableSwap,
): SwapIconAssets => {
    const displaySwap: SwapAssetRoute = {
        type: swap.type,
        assetSend: swap.from,
        assetReceive: swap.to,
    };

    return {
        send: getFinalAssetSend(displaySwap, true),
        receive: getFinalAssetReceive(displaySwap, true),
    };
};

export const swapRouteText = (assets: SwapIconAssets) => ({
    send: getAssetLabel(assets.send),
    receive: getAssetLabel(assets.receive),
});

export const SwapIcons = (props: { assets: SwapIconAssets }) => (
    <span
        class="swaplist-asset"
        title={`${getAssetLabel(props.assets.send)} to ${getAssetLabel(props.assets.receive)}`}
        aria-label={`${getAssetLabel(props.assets.send)} to ${getAssetLabel(props.assets.receive)}`}>
        <SwapListAssetIcon asset={props.assets.send} />
        <VsArrowSmallRight />
        <SwapListAssetIcon asset={props.assets.receive} />
    </span>
);

// SwapSha (D62): the swap's coins in words under its ID, so a swap reads
// "Spamcoin (SHA-256) to Bitcoin (BLAKE2b)" while it runs.
export const SwapRoute = (props: { assets: SwapIconAssets }) => {
    const { t } = useGlobalContext();

    return (
        <p class="swap-route" data-testid="swap-route">
            {t("swap_route", swapRouteText(props.assets))}
        </p>
    );
};
