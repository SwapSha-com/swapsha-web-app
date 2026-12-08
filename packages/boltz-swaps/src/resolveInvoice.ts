import { fetchBolt12Invoice } from "./client.ts";
import {
    InvoiceType,
    decodeInvoice,
    isBolt12Offer,
    isInvoice,
    validateInvoiceForOffer,
} from "./invoice.ts";
import { fetchLnurl, isLnurl, stripLightningPrefix } from "./lnurl.ts";
import type { FetchOptions } from "./types.ts";

export type ResolveInvoiceResult = { invoice: string; type: InvoiceType };

export type ResolveInvoiceOptions = FetchOptions;

// Resolves any Lightning destination (BOLT12 offer, LNURL, Lightning address,
// or a plain BOLT11/BOLT12 invoice) into a payable invoice for the given
// amount.
export const resolveInvoice = async (
    param: string,
    amountSat: number,
    opts?: ResolveInvoiceOptions,
): Promise<ResolveInvoiceResult> => {
    const p = stripLightningPrefix(param.trim());

    if (isBolt12Offer(p)) {
        const { invoice } = await fetchBolt12Invoice(p, amountSat, {
            signal: opts?.signal,
            timeoutMs: opts?.timeoutMs,
        });
        validateInvoiceForOffer(p, invoice);
        return { invoice, type: InvoiceType.Bolt12 };
    }

    // SwapSha: a Lightning address resolves through LNURL only, which
    // contacts just the address's own domain. Upstream also raced a BIP-353
    // DNS lookup through a DNS-over-HTTPS resolver (D54).
    if (isLnurl(p)) {
        const invoice = await fetchLnurl(p, amountSat, {
            signal: opts?.signal,
            timeoutMs: opts?.timeoutMs,
        });
        return { invoice, type: decodeInvoice(invoice).type };
    }

    // Network-aware gate: rejects e.g. BOLT11 invoices for another network,
    // which decodeInvoice alone would accept.
    if (!isInvoice(p)) {
        throw new Error("invalid invoice");
    }

    const { type } = decodeInvoice(p);
    return { invoice: p, type };
};
