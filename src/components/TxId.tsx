import { BTC } from "../consts/Assets";
import { useGlobalContext } from "../context/Global";
import type { DictKey } from "../i18n/i18n";
import CopyButton from "./CopyButton";

// A transaction's ID with a button to copy it, and the name of a block
// explorer of its chain (a tester, Dec 22). No link: the page is often open
// in Tor Browser, and where a lookup goes is the person's own choice.
export const explorerOf = (asset: string): string =>
    asset === BTC ? "mempool.guide" : "mempool.space";

const TxId = (props: { label: DictKey; id: string; asset: string }) => {
    const { t } = useGlobalContext();

    return (
        <div class="tx-id" data-testid="tx-id">
            <p class="tx-id-label">{t(props.label)}</p>
            <div class="tx-id-row">
                <code>{props.id}</code>
                <CopyButton label="copy_txid" data={() => props.id} />
            </div>
            <p class="tx-id-hint">
                {t("tx_id_hint", {
                    explorer: explorerOf(props.asset),
                    asset: props.asset,
                })}
            </p>
        </div>
    );
};

export default TxId;
