import { For, Match, Show, Switch, createSignal } from "solid-js";

import SettingsCog from "../components/settings/SettingsCog";
import { SHA256 } from "../consts/Assets";
import { useGlobalContext } from "../context/Global";
import {
    type AskCoin,
    type CheckedCoin,
    type CoinCheckState,
    type CoinsChecked,
    checkCoins,
    looksLikeAddress,
    verdictOf,
    worthAgain,
} from "../utils/coinCheck";
import { fetcher } from "../utils/helper";
import { scanOwnNodeAddress } from "../utils/ownNodes";

// SwapSha D78 (the operator, Dec 17): "Check my Spamcoin". Someone about to
// pay a swap with Spamcoin gives the address the coins are at; this install's
// own SHA-256 node finds the coins there (D67's scan), and the provider runs
// on each the check it would run on the swap's payment (D18, with D63's
// budget). So they learn before paying whether the swap would be turned down,
// and what to do about it: merge the coins with a proven one.
//
// Coins of the BLAKE2b chain are signed for that chain only and always pass,
// so this page is for Spamcoin alone.

/** Asks the provider about one coin of the SHA-256 chain */
export const askProvider: AskCoin = async (txid, vout) => {
    try {
        return await fetcher<CoinCheckState>(
            `/v2/chain/${SHA256}/coin/${txid}/check?vout=${vout}`,
        );
    } catch (e) {
        // 429: its queue is full; the caller asks again
        if (e instanceof Error && e.message.includes("Too many checks")) {
            return undefined;
        }
        throw e;
    }
};

type Stage =
    | { at: "idle" }
    | { at: "scanning" }
    | { at: "checking"; done: number; of: number; transactions: number }
    | { at: "done"; checked: CoinsChecked }
    | { at: "failed"; message: string };

export const CheckCoinsForm = (props: { ask?: AskCoin }) => {
    const { t } = useGlobalContext();
    const [address, setAddress] = createSignal("");
    const [stage, setStage] = createSignal<Stage>({ at: "idle" });

    const busy = () => stage().at === "scanning" || stage().at === "checking";

    const run = async () => {
        const where = address().trim();
        if (!looksLikeAddress(where) || busy()) {
            return;
        }
        setStage({ at: "scanning" });
        try {
            const found = await scanOwnNodeAddress(SHA256, where);
            const checked = await checkCoins(
                props.ask ?? askProvider,
                found.map(({ txid, vout, value }) => ({ txid, vout, value })),
                (done, of, state) =>
                    setStage({
                        at: "checking",
                        done,
                        of,
                        transactions:
                            state?.state === "checking"
                                ? state.transactions
                                : 0,
                    }),
            );
            setStage({ at: "done", checked });
        } catch (e) {
            setStage({
                at: "failed",
                message: e instanceof Error ? e.message : String(e),
            });
        }
    };

    const why = (coin: CheckedCoin) => {
        const { result } = coin;
        if (result.state === "proven") {
            return t("check_coins_coin_proven");
        }
        switch (result.why) {
            case "too-long":
                return t("check_coins_coin_too_long");
            case "shared":
                return t("check_coins_coin_shared");
            case "not-found":
                return t("check_coins_coin_not_found");
            default:
                return t("check_coins_coin_busy");
        }
    };

    const done = () => {
        const now = stage();
        return now.at === "done" ? now.checked : undefined;
    };
    const checking = () => {
        const now = stage();
        return now.at === "checking" ? now : undefined;
    };
    const failed = () => {
        const now = stage();
        return now.at === "failed" ? now : undefined;
    };

    return (
        <div class="frame check-coins" data-testid="check-coins">
            <header>
                <SettingsCog />
                <h2 class="frame-title">{t("check_coins")}</h2>
            </header>
            <p>{t("check_coins_explanation")}</p>
            <p>{t("check_coins_one_address")}</p>

            <input
                type="text"
                data-testid="check-coins-address"
                placeholder={t("check_coins_address")}
                autocomplete="off"
                spellcheck={false}
                value={address()}
                disabled={busy()}
                onInput={(e) => setAddress(e.currentTarget.value)}
            />
            <div class="btns">
                <button
                    class="btn"
                    type="button"
                    data-testid="check-coins-run"
                    disabled={busy() || !looksLikeAddress(address().trim())}
                    onClick={() => void run()}>
                    {t("check_coins_run")}
                </button>
            </div>

            <p class="check-coins-status" data-testid="check-coins-status">
                <Switch>
                    <Match when={stage().at === "scanning"}>
                        {t("check_coins_scanning")}
                    </Match>
                    <Match when={checking()} keyed>
                        {(now) =>
                            t("check_coins_checking", {
                                done: Math.min(now.done + 1, now.of),
                                of: now.of,
                                transactions: now.transactions,
                            })
                        }
                    </Match>
                    <Match when={failed()} keyed>
                        {(now) => now.message}
                    </Match>
                </Switch>
            </p>

            <Show when={done()} keyed>
                {(checked) => (
                    <div data-testid="check-coins-result">
                        <p
                            class="check-coins-verdict"
                            data-verdict={verdictOf(checked)}
                            data-testid="check-coins-verdict">
                            {t(`check_coins_verdict_${verdictOf(checked)}`)}
                        </p>
                        <ul class="check-coins-list">
                            <For each={checked.coins}>
                                {(coin) => (
                                    <li
                                        data-state={coin.result.state}
                                        data-testid="check-coins-coin">
                                        <span class="check-coins-coin">
                                            {coin.value.toLocaleString("en-US")}{" "}
                                            sats ({coin.txid.slice(0, 8)}...:
                                            {coin.vout})
                                        </span>{" "}
                                        {why(coin)}
                                    </li>
                                )}
                            </For>
                        </ul>
                        <Show when={checked.skipped > 0}>
                            <p data-testid="check-coins-skipped">
                                {t("check_coins_skipped", {
                                    count: checked.skipped,
                                })}
                            </p>
                        </Show>
                        <Show
                            when={checked.coins.some((c) =>
                                worthAgain(c.result),
                            )}>
                            <p>{t("check_coins_again")}</p>
                        </Show>
                        <Show
                            when={
                                verdictOf(checked) === "some" ||
                                verdictOf(checked) === "none"
                            }>
                            <div
                                class="check-coins-fix"
                                data-testid="check-coins-fix">
                                <h3>{t("check_coins_fix")}</h3>
                                <ol>
                                    {/* Dec 17, first use: with a coin that
                                        passes already here, there is none
                                        to go and get */}
                                    <Show
                                        when={verdictOf(checked) === "none"}
                                        fallback={
                                            <li data-testid="check-coins-fix-have">
                                                {t("check_coins_fix_have")}
                                            </li>
                                        }>
                                        <li data-testid="check-coins-fix-get">
                                            {t("check_coins_fix_1")}
                                        </li>
                                    </Show>
                                    <li>{t("check_coins_fix_2")}</li>
                                    <li>{t("check_coins_fix_3")}</li>
                                </ol>
                                <p>{t("check_coins_fix_why")}</p>
                            </div>
                        </Show>
                    </div>
                )}
            </Show>
        </div>
    );
};

const CheckCoins = () => <CheckCoinsForm />;

export default CheckCoins;
