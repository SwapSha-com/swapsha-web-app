import { chooseUrl, config } from "../config";

// SwapSha: a link to the asset's block explorer, when one is configured.
export const blockExplorerLink = (
    asset: string,
    isTxId: boolean,
    val: string,
): string | undefined => {
    const baseUrl = chooseUrl(config.assets?.[asset]?.blockExplorerUrl);
    if (baseUrl === undefined) {
        return undefined;
    }

    return `${baseUrl}/${isTxId ? "tx" : "address"}/${val}`;
};
