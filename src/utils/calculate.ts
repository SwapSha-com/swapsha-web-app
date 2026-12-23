import { BigNumber } from "bignumber.js";
import { SwapType } from "boltz-swaps/types";

import { BTC } from "../consts/Assets";

const bigCeil = (big: BigNumber): BigNumber => {
    return big.integerValue(BigNumber.ROUND_CEIL);
};

const bigFloor = (big: BigNumber): BigNumber => {
    return big.integerValue(BigNumber.ROUND_FLOOR);
};

// SwapSha (D19): a rate other than one for one. `rate` is how many coins
// the user receives for one coin sent, before fees; upstream's pairs are all
// pegged, so its amounts never used one. The provider works a chain swap out
// as: what the user sends, times the rate; less the percentage fee, rounded
// up, taken from that product; less the miner fees; rounded down
// (swapsha-backend Renegotiator.calculateServerLockAmount). This follows it
// step by step, in plain numbers as the provider does, so both arrive at the
// same amounts. At rate 1 the amounts are worked out as before.
const hasRate = (rate: number, swapType: SwapType) =>
    rate !== 1 &&
    Number.isFinite(rate) &&
    rate > 0 &&
    swapType !== SwapType.Submarine;

/**
 * The rate in the direction of a swap. The provider gives the pair's rate,
 * SHA-256 coins per BTC, the same number in both directions: sending BTC the
 * user gets that many times the amount, sending SHA-256 the amount divided
 * by it. A missing or impossible rate counts as one for one.
 */
export const directionRate = (
    pairRate: number | undefined,
    from: string,
): number => {
    if (pairRate === undefined || !Number.isFinite(pairRate) || pairRate <= 0) {
        return 1;
    }
    return from === BTC ? pairRate : 1 / pairRate;
};

/**
 * The limits on what the user sends. The provider's limits are in SHA-256
 * sats for both directions, and a BTC amount counts at the rate (it checks
 * the amount sent times the rate, rounded down). So for someone sending BTC
 * they are the limits divided by the rate; sending SHA-256, they apply as
 * they are.
 */
export const sendLimits = (
    limits: { minimal: number; maximal: number },
    pairRate: number | undefined,
    from: string,
): { minimal: number; maximal: number } => {
    const rate = directionRate(pairRate, from);
    if (rate === 1 || from !== BTC) {
        return { minimal: limits.minimal, maximal: limits.maximal };
    }
    return {
        minimal: Math.ceil(limits.minimal / rate),
        maximal: Math.floor(limits.maximal / rate),
    };
};

export const calculateReceiveAmount = (
    sendAmount: BigNumber,
    boltzFee: number,
    minerFee: number,
    swapType: SwapType,
    rate: number = 1,
): BigNumber => {
    if (hasRate(rate, swapType)) {
        const converted = sendAmount.toNumber() * rate;
        const percentageFee = Math.ceil((boltzFee / 100) * converted);
        const received = Math.floor(converted - (percentageFee + minerFee));
        return BigNumber(Number.isFinite(received) ? Math.max(received, 0) : 0);
    }

    const receiveAmount =
        swapType !== SwapType.Submarine
            ? sendAmount
                  .minus(bigCeil(sendAmount.times(boltzFee).div(100)))
                  .minus(minerFee)
            : sendAmount
                  .minus(minerFee)
                  .div(BigNumber(1).plus(BigNumber(boltzFee).div(100)));
    return BigNumber.maximum(bigFloor(receiveAmount), 0);
};

export const calculateBoltzFeeOnSend = (
    sendAmount: BigNumber,
    boltzFee: number,
    minerFee: number,
    swapType: SwapType,
    rate: number = 1,
): BigNumber => {
    if (sendAmount.isNaN()) {
        return BigNumber(0);
    }

    // The fee is taken from what the user receives, so it is in that coin
    if (hasRate(rate, swapType)) {
        return BigNumber(
            Math.ceil((boltzFee / 100) * (sendAmount.toNumber() * rate)),
        );
    }

    let fee: BigNumber;

    if (swapType !== SwapType.Submarine) {
        fee = bigCeil(sendAmount.times(boltzFee).div(100));
    } else {
        fee = sendAmount
            .minus(
                calculateReceiveAmount(
                    sendAmount,
                    boltzFee,
                    minerFee,
                    swapType,
                ),
            )
            .minus(minerFee);

        if (sendAmount.toNumber() < minerFee) {
            fee = BigNumber(0);
        }
    }

    return bigCeil(fee);
};

export const calculateSendAmount = (
    receiveAmount: BigNumber,
    boltzFee: number,
    minerFee: number,
    swapType: SwapType,
    rate: number = 1,
): BigNumber => {
    // The least to send so that at least receiveAmount arrives
    if (hasRate(rate, swapType)) {
        const wanted = receiveAmount.toNumber();
        let send = Math.ceil((wanted + minerFee) / rate / (1 - boltzFee / 100));
        if (!Number.isFinite(send) || send < 0) {
            return BigNumber(0);
        }
        const received = (amount: number) =>
            calculateReceiveAmount(
                BigNumber(amount),
                boltzFee,
                minerFee,
                swapType,
                rate,
            ).toNumber();
        // Rounding can leave it a coin or two off either way
        for (let i = 0; i < 100 && received(send) < wanted; i++) {
            send += 1;
        }
        for (
            let i = 0;
            i < 100 && send > 0 && received(send - 1) >= wanted;
            i++
        ) {
            send -= 1;
        }
        return BigNumber(send);
    }

    return swapType !== SwapType.Submarine
        ? bigCeil(
              receiveAmount
                  .plus(minerFee)
                  .div(BigNumber(1).minus(BigNumber(boltzFee).div(100))),
          )
        : bigFloor(
              receiveAmount
                  .plus(
                      bigCeil(
                          receiveAmount.times(BigNumber(boltzFee).div(100)),
                      ),
                  )
                  .plus(minerFee),
          );
};

/**
 * Dec 23: the swap's total fee as a share of what the swap is worth, both in
 * the receiving coin (the fee is taken from what the user receives); a
 * string such as "1.8%", or undefined while there is no amount.
 */
export const feePercentText = (
    totalFee: BigNumber,
    receiveAmount: BigNumber,
): string | undefined => {
    const gross = receiveAmount.plus(totalFee);
    if (!gross.isFinite() || gross.lte(0) || receiveAmount.lte(0)) {
        return undefined;
    }
    const percent = totalFee.div(gross).times(100);
    return `${percent.toFixed(1)}%`;
};
