import LoadingSpinner from "../components/LoadingSpinner";
import { useGlobalContext } from "../context/Global";

// SwapSha: on-chain claims are made by the page itself (SwapChecker); this
// status only says the lockup is confirmed. Upstream's Ethereum claim flows
// (router, DEX hops, bridges) are gone (D52).
const TransactionConfirmed = () => {
    const { t } = useGlobalContext();

    return (
        <div>
            <h2>{t("tx_confirmed")}</h2>
            <p>{t("tx_ready_to_claim")}</p>
            <LoadingSpinner />
        </div>
    );
};

export default TransactionConfirmed;
