import { useParams } from "@solidjs/router";
import BigNumber from "bignumber.js";
import type {
    ChainPairTypeTaproot,
    Pairs,
    ReversePairTypeTaproot,
    SubmarinePairTypeTaproot,
} from "boltz-swaps/client";
import { SwapType } from "boltz-swaps/types";
import { BiSolidHelpCircle } from "solid-icons/bi";
import { type Accessor, Show, createResource } from "solid-js";

import { LN } from "../consts/Assets";
import { useCreateContext } from "../context/Create";
import { useGlobalContext } from "../context/Global";
import { calculateBoltzFeeOnSend } from "../utils/calculate";
import { formatAmount, formatDenomination } from "../utils/denomination";
import { getPair, isMobile } from "../utils/helper";
import type { ChainSwap } from "../utils/swapCreator";
import Tooltip from "./settings/Tooltip";

const getTotalChainFees = ({
    pairs,
    sendAmount,
    assetSend,
    assetReceive,
}: {
    sendAmount: Accessor<BigNumber>;
    pairs: Accessor<Pairs | undefined>;
    assetSend: Accessor<string>;
    assetReceive: Accessor<string>;
}) => {
    const chainPair = getPair(
        pairs(),
        SwapType.Chain,
        assetSend(),
        assetReceive(),
    ) as ChainPairTypeTaproot;

    const chainMinerFees =
        chainPair.fees.minerFees.server + chainPair.fees.minerFees.user.claim;
    return calculateBoltzFeeOnSend(
        sendAmount(),
        chainPair.fees.percentage,
        chainMinerFees,
        SwapType.Chain,
    ).plus(chainMinerFees);
};

const getTotalSubmarineFees = ({
    pairs,
    sendAmount,
    assetSend,
}: {
    pairs: Accessor<Pairs | undefined>;
    sendAmount: Accessor<BigNumber>;
    assetSend: Accessor<string>;
}) => {
    const submarinePair = getPair(
        pairs(),
        SwapType.Submarine,
        assetSend(),
        LN,
    ) as SubmarinePairTypeTaproot;

    return calculateBoltzFeeOnSend(
        sendAmount(),
        submarinePair.fees.percentage,
        submarinePair.fees.minerFees,
        SwapType.Submarine,
    ).plus(submarinePair.fees.minerFees);
};

const getTotalReverseFees = ({
    pairs,
    sendAmount,
    assetReceive,
}: {
    pairs: Accessor<Pairs | undefined>;
    sendAmount: Accessor<BigNumber>;
    assetReceive: Accessor<string>;
}) => {
    const reversePair = getPair(
        pairs(),
        SwapType.Reverse,
        LN,
        assetReceive(),
    ) as ReversePairTypeTaproot;

    const reverseMinerFees =
        reversePair.fees.minerFees.claim + reversePair.fees.minerFees.lockup;
    return calculateBoltzFeeOnSend(
        sendAmount(),
        reversePair.fees.percentage,
        reverseMinerFees,
        SwapType.Reverse,
    ).plus(reverseMinerFees);
};

// SwapSha: the fees a direct chain swap saves over paying a Lightning invoice
// whose magic routing hint names an on-chain address (submarine plus reverse).
// Upstream assumed the hint pointed to Liquid; here it uses the hint's asset.
export const getMagicRoutingHintSavedFees = ({
    pairs,
    assetSend,
    sendAmount,
    assetReceive,
}: {
    pairs: Accessor<Pairs | undefined>;
    assetSend: Accessor<string>;
    sendAmount: Accessor<BigNumber>;
    assetReceive: Accessor<string>;
}) => {
    const chainFee = getTotalChainFees({
        pairs,
        sendAmount,
        assetSend,
        assetReceive,
    });
    const submarineFee = getTotalSubmarineFees({
        pairs,
        sendAmount,
        assetSend,
    });
    const reverseFee = getTotalReverseFees({
        pairs,
        sendAmount,
        assetReceive,
    });

    const savedFees = submarineFee.plus(reverseFee).minus(chainFee);

    return savedFees.toString();
};

const OptimizedRoute = () => {
    const params = useParams<{ id: string }>();

    const { t, denomination, separator, getSwap } = useGlobalContext();
    const { pair } = useCreateContext();

    const [swap] = createResource(async () => {
        if (typeof params.id !== "string") {
            return undefined;
        }

        return await getSwap<ChainSwap>(params.id);
    });

    return (
        <Show
            when={
                swap.state === "ready" &&
                swap()?.magicRoutingHintSavedFees !== undefined
            }>
            <span class="optimized-route">
                ✨{" "}
                {t("optimized_route_amount", {
                    amount: formatAmount(
                        BigNumber(swap()?.magicRoutingHintSavedFees ?? 0),
                        denomination(),
                        separator(),
                        pair().fromAsset,
                    ),
                    denomination: formatDenomination(
                        denomination(),
                        pair().fromAsset,
                    ),
                })}
                <Tooltip
                    label={{
                        key: "applied_routing_hint",
                        variables: {
                            asset: pair().toAsset,
                        },
                    }}
                    direction={[isMobile() ? "left" : "right"]}>
                    <BiSolidHelpCircle size={18} opacity={0.5} />
                </Tooltip>
            </span>
        </Show>
    );
};

export default OptimizedRoute;
