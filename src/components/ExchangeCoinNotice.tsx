import { Show } from "solid-js";

import { SHA256 } from "../consts/Assets";
import { useGlobalContext } from "../context/Global";
import { checkCoinsPath } from "../utils/coinCheck";

// SwapSha (blueprint D18, D63; the operator, Dec 14): before it locks, the
// provider checks that the coin a user pays with cannot be spent again on the
// other chain, and gives that check a budget. A coin that came out of an
// exchange has too long a history for it, so the swap is turned down, and the
// user learns of it only after paying (swaps w5LY5C19tnps and cy3EGMV7hAc5).
// This says so before they pay. Coins of the BLAKE2b chain are signed for that
// chain only and pass the check at once, so the notice is for Spamcoin.
const ExchangeCoinNotice = (props: { asset: string }) => {
    const { t } = useGlobalContext();

    return (
        <Show when={props.asset === SHA256}>
            <div
                class="exchange-coin-notice"
                data-testid="exchange-coin-notice">
                <strong>{t("exchange_coin_notice_title")}</strong>{" "}
                {t("exchange_coin_notice")}{" "}
                <a
                    class="offline-rescue-link"
                    data-testid="check-coins-open"
                    href={checkCoinsPath}>
                    {t("check_coins_open")}
                </a>
            </div>
        </Show>
    );
};

export default ExchangeCoinNotice;
