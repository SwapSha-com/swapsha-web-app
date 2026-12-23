import btcGoldSvg from "../../assets/btc-gold.svg";
import btcSvg from "../../assets/btc.svg";
import satGoldSvg from "../../assets/sat-gold.svg";
import satSvg from "../../assets/sat.svg";
import { BTC, LN, SHA256, unitSignCoin } from "../../consts/Assets";
import { Denomination as Denoms } from "../../consts/Enums";
import { useCreateContext } from "../../context/Create";
import { useGlobalContext } from "../../context/Global";
import { formatDenomination } from "../../utils/denomination";

const Denomination = () => {
    const { denomination, setDenomination, t } = useGlobalContext();
    const { pair } = useCreateContext();

    // SwapSha D64: the switch names the coin sent, "SPM" when sending
    // Spamcoin, "BTC" when sending Bitcoin (BLAKE2b) or over Lightning.
    // Dec 22 (the operator): both sides carry the coin's sign, in its colour
    // (Spamcoin orange, the gold of the Bitcoin (BLAKE2b) coin icon), and the
    // small unit of Spamcoin is Spamsuits.
    const wholeCoin = () => {
        const sent = pair().fromAsset;
        return sent === undefined || sent === LN ? BTC : sent;
    };
    const coin = () => unitSignCoin(wholeCoin());
    const gold = () => coin() !== SHA256;
    const wholeCoinLabel = () => formatDenomination(Denoms.Btc, wholeCoin());
    const smallUnitLabel = () => formatDenomination(Denoms.Sat, wholeCoin());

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
                <span
                    class="denominator"
                    data-denominator={Denoms.Btc}
                    data-coin={coin()}
                />
                {wholeCoinLabel()}
            </button>
            <button
                data-testid="sats-denomination-button"
                class={denomination() == Denoms.Sat ? "active" : ""}
                onClick={() => setDenomination(Denoms.Sat)}>
                <span
                    class="denominator"
                    data-denominator={Denoms.Sat}
                    data-coin={coin()}
                />
                {smallUnitLabel()}
            </button>
        </div>
    );

    const Mobile = () => (
        <div
            class="denomination-mobile denomination toggle"
            title={t("denomination_tooltip")}
            data-coin={coin()}
            onClick={toggleDenomination}>
            <img
                src={gold() ? btcGoldSvg : btcSvg}
                class={denomination() == Denoms.Btc ? "active" : ""}
                alt={wholeCoinLabel()}
            />
            <img
                src={gold() ? satGoldSvg : satSvg}
                class={denomination() == Denoms.Sat ? "active" : ""}
                alt={smallUnitLabel()}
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
