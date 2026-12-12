import { Show } from "solid-js";

import btcSvg from "../../assets/btc.svg";
import satSvg from "../../assets/sat.svg";
import { BTC, LN } from "../../consts/Assets";
import { Denomination as Denoms } from "../../consts/Enums";
import { useCreateContext } from "../../context/Create";
import { useGlobalContext } from "../../context/Global";
import { formatDenomination } from "../../utils/denomination";

const Denomination = () => {
    const { denomination, setDenomination, t } = useGlobalContext();
    const { pair } = useCreateContext();

    // SwapSha D64: the whole-coin side of the switch names the coin sent,
    // "SPM" when sending Spamcoin, "BTC" when sending Bitcoin (BLAKE2b) or
    // over Lightning. Upstream showed "BTC" in every case.
    const wholeCoin = () => {
        const sent = pair().fromAsset;
        return sent === undefined || sent === LN ? BTC : sent;
    };
    // The whole-coin glyph is Bitcoin's; another coin shows its ticker alone
    const hasGlyph = () => wholeCoin() === BTC;
    const wholeCoinLabel = () => formatDenomination(Denoms.Btc, wholeCoin());

    const toggleDenomination = () => {
        setDenomination(
            denomination() === Denoms.Btc ? Denoms.Sat : Denoms.Btc,
        );
    };

    const Desktop = () => (
        <div class="denomination-desktop" title={t("denomination_tooltip")}>
            <button
                data-testid="btc-denomination-button"
                class={denomination() == Denoms.Btc ? "active" : ""}
                onClick={() => setDenomination(Denoms.Btc)}>
                <Show when={hasGlyph()}>
                    <span class="denominator" data-denominator={Denoms.Btc} />
                </Show>
                {wholeCoinLabel()}
            </button>
            <button
                data-testid="sats-denomination-button"
                class={denomination() == Denoms.Sat ? "active" : ""}
                onClick={() => setDenomination(Denoms.Sat)}>
                <span class="denominator" data-denominator={Denoms.Sat} />
                {formatDenomination(Denoms.Sat, Denoms.Sat)}
            </button>
        </div>
    );

    const Mobile = () => (
        <div
            class="denomination-mobile denomination toggle"
            title={t("denomination_tooltip")}
            onClick={toggleDenomination}>
            <Show
                when={hasGlyph()}
                fallback={
                    <span
                        data-testid="whole-coin-ticker"
                        class={
                            denomination() == Denoms.Btc
                                ? "denomination-ticker active"
                                : "denomination-ticker"
                        }>
                        {wholeCoinLabel()}
                    </span>
                }>
                <img
                    src={btcSvg}
                    class={denomination() == Denoms.Btc ? "active" : ""}
                    alt="denominator"
                />
            </Show>
            <img
                src={satSvg}
                class={denomination() == Denoms.Sat ? "active" : ""}
                alt="denominator"
            />
        </div>
    );

    return (
        <>
            <Mobile />
            <Desktop />
        </>
    );
};

export default Denomination;
