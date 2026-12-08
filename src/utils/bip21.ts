import { BigNumber } from "bignumber.js";

import { BTC } from "../consts/Assets";
import { Denomination } from "../consts/Enums";
import { formatAmountDenomination } from "./denomination";
import { bitcoinPrefix } from "./invoice";

// SwapSha D58: a bitcoin: link for a lockup address, written the way
// validateBip21 reads one. Providers before backend patch 0067 send no link
// for a SHA256 lockup, and the page shows its QR code and wallet button from
// the link, so it builds one from the lockup address and amount; the
// address is then checked against the swap tree like any other.
export const encodeBip21 = (address: string, amount: number): string =>
    amount === 0
        ? `${bitcoinPrefix}${address}`
        : `${bitcoinPrefix}${address}?amount=${formatAmountDenomination(
              BigNumber(amount),
              Denomination.Btc,
              ".",
              BTC,
          )}`;
