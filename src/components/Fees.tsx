import { SwapType } from "boltz-swaps/types";
import { type Accessor, Show, createEffect, onMount } from "solid-js";

import { config } from "../config";
import { LBTC } from "../consts/Assets";
import { useCreateContext } from "../context/Create";
import { useGlobalContext } from "../context/Global";
import { isConfidentialAddress } from "../utils/compat";
import FeesCollapse from "./FeesCollapse";
import Denomination from "./settings/Denomination";

const ppmFactor = 10_000;

// When sending to an unconfidential address, we need to add an extra
// confidential OP_RETURN output with 1 sat inside
export const unconfidentialExtra = 5;

export const getFeeHighlightClass = (
    fee: number,
    regularFee?: number,
): string | undefined => {
    if (regularFee === undefined) {
        return undefined;
    }

    if (fee < 0) {
        return "negative-fee";
    }

    if (fee >= 0 && fee < regularFee) {
        return "lower-fee";
    }

    return "";
};

export const isToUnconfidentialLiquid = ({
    assetReceive,
    addressValid,
    onchainAddress,
}: {
    assetReceive: Accessor<string>;
    addressValid: Accessor<boolean>;
    onchainAddress: Accessor<string>;
}) =>
    assetReceive() === LBTC &&
    addressValid() &&
    !isConfidentialAddress(onchainAddress());

export const RoutingFee = () => {
    const { t } = useGlobalContext();
    const { pair } = useCreateContext();

    return (
        <Show when={pair().maxRoutingFee !== undefined}>
            <span class="fees-extra-line">
                {t("routing_fee_limit")}:{" "}
                <span data-testid="routing-fee-limit">
                    {pair().maxRoutingFee! * ppmFactor} ppm
                </span>
            </span>
        </Show>
    );
};

const Fees = () => {
    const { pairs, fetchPairs, fetchRegularPairs } = useGlobalContext();
    const {
        pair,
        setMaximum,
        setMinimum,
        setLimitsLoading,
        setMinerFee,
        setBoltzFee,
        onchainAddress,
        addressValid,
    } = useCreateContext();

    const assetReceive = () => pair().toAsset;

    createEffect(() => {
        const updateMinerFee = (fee: number) => {
            setMinerFee(fee);
        };

        if (!pairs()) {
            setLimitsLoading(true);
            return;
        }

        if (!pair().isRoutable) {
            setLimitsLoading(false);
            setMinimum(0);
            setMaximum(0);
            return;
        }

        setBoltzFee(pair().feePercentage);

        const swapToCreate = pair().swapToCreate;
        if (!swapToCreate) {
            setLimitsLoading(false);
            return;
        }

        switch (swapToCreate.type) {
            case SwapType.Submarine:
                updateMinerFee(pair().minerFees);
                break;

            case SwapType.Reverse:
            case SwapType.Chain: {
                let fee = pair().minerFees;
                if (
                    isToUnconfidentialLiquid({
                        assetReceive,
                        addressValid,
                        onchainAddress,
                    })
                ) {
                    fee += unconfidentialExtra;
                }

                updateMinerFee(fee);
                break;
            }
        }

        const initiatingPair = pair();
        setLimitsLoading(true);
        void Promise.all([
            initiatingPair.getMinimum(),
            initiatingPair.getMaximum(),
        ])
            .then(([min, max]) => {
                if (pair() !== initiatingPair) {
                    return;
                }

                setMinimum(min);
                setMaximum(max);
                setLimitsLoading(false);
            })
            .catch(() => {
                if (pair() !== initiatingPair) {
                    return;
                }
                setLimitsLoading(false);
            });
    });

    void fetchPairs();

    onMount(() => {
        if (config.isPro) {
            void fetchRegularPairs();
        }
    });

    return (
        <div class="fees-dyn">
            <div class="fees-dyn-denom">
                <Denomination />
            </div>
            <div class="fees-dyn-right">
                <FeesCollapse />
            </div>
        </div>
    );
};

export default Fees;
