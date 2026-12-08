import { LnurlAmountError, LnurlAmountErrorKind } from "boltz-swaps/errors";
import { InvoiceType } from "boltz-swaps/invoice";
import { resolveInvoice } from "boltz-swaps/resolveInvoice";

import type * as ClientModule from "../src/client.ts";
import type * as InvoiceModule from "../src/invoice.ts";
import type * as LnurlModule from "../src/lnurl.ts";

const {
    isBolt12OfferMock,
    decodeInvoiceMock,
    validateInvoiceForOfferMock,
    isLnurlMock,
    fetchLnurlMock,
    fetchBolt12InvoiceMock,
} = vi.hoisted(() => ({
    isBolt12OfferMock: vi.fn(),
    decodeInvoiceMock: vi.fn(),
    validateInvoiceForOfferMock: vi.fn(),
    isLnurlMock: vi.fn(),
    fetchLnurlMock: vi.fn(),
    fetchBolt12InvoiceMock: vi.fn(),
}));

vi.mock("../src/invoice.ts", async (importActual) => ({
    ...(await importActual<typeof InvoiceModule>()),
    isBolt12Offer: isBolt12OfferMock,
    decodeInvoice: decodeInvoiceMock,
    validateInvoiceForOffer: validateInvoiceForOfferMock,
}));

vi.mock("../src/lnurl.ts", async (importActual) => ({
    ...(await importActual<typeof LnurlModule>()),
    isLnurl: isLnurlMock,
    fetchLnurl: fetchLnurlMock,
}));

vi.mock("../src/client.ts", async (importActual) => ({
    ...(await importActual<typeof ClientModule>()),
    fetchBolt12Invoice: fetchBolt12InvoiceMock,
}));

describe("resolveInvoice", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        isBolt12OfferMock.mockReturnValue(false);
        isLnurlMock.mockReturnValue(false);
        decodeInvoiceMock.mockImplementation((invoice: string) => ({
            type: invoice.startsWith("lni")
                ? InvoiceType.Bolt12
                : InvoiceType.Bolt11,
            satoshis: 0,
            preimageHash: "",
        }));
    });

    test("resolves a BOLT12 offer via fetch + validate", async () => {
        isBolt12OfferMock.mockReturnValue(true);
        fetchBolt12InvoiceMock.mockResolvedValue({ invoice: "lni1offerinv" });

        const result = await resolveInvoice("lno1offer", 1000);

        expect(result).toEqual({
            invoice: "lni1offerinv",
            type: InvoiceType.Bolt12,
        });
        expect(fetchBolt12InvoiceMock).toHaveBeenCalledWith("lno1offer", 1000, {
            signal: undefined,
            timeoutMs: undefined,
        });
        expect(validateInvoiceForOfferMock).toHaveBeenCalledWith(
            "lno1offer",
            "lni1offerinv",
        );
        expect(fetchLnurlMock).not.toHaveBeenCalled();
    });

    test("forwards a custom timeout to the BOLT12 fetch", async () => {
        isBolt12OfferMock.mockReturnValue(true);
        fetchBolt12InvoiceMock.mockResolvedValue({ invoice: "lni1offerinv" });

        await resolveInvoice("lno1offer", 1000, { timeoutMs: 5_000 });

        expect(fetchBolt12InvoiceMock).toHaveBeenCalledWith("lno1offer", 1000, {
            signal: undefined,
            timeoutMs: 5_000,
        });
    });

    test("passes a plain BOLT11 invoice through", async () => {
        const result = await resolveInvoice("lnbc1plain", 1000);

        expect(result).toEqual({
            invoice: "lnbc1plain",
            type: InvoiceType.Bolt11,
        });
        expect(fetchLnurlMock).not.toHaveBeenCalled();
        expect(fetchBolt12InvoiceMock).not.toHaveBeenCalled();
    });

    test("strips a lightning: prefix before routing", async () => {
        await resolveInvoice("lightning:lnbc1plain", 1000);
        expect(decodeInvoiceMock).toHaveBeenCalledWith("lnbc1plain");
    });

    test("resolves a bech32 LNURL", async () => {
        isLnurlMock.mockReturnValue(true);
        fetchLnurlMock.mockResolvedValue("lnbc1fromlnurl");

        const result = await resolveInvoice("lnurl1abc", 1000);

        expect(result).toEqual({
            invoice: "lnbc1fromlnurl",
            type: InvoiceType.Bolt11,
        });
        expect(fetchLnurlMock).toHaveBeenCalledWith("lnurl1abc", 1000, {
            signal: undefined,
            timeoutMs: undefined,
        });
    });

    // SwapSha: Lightning addresses resolve through LNURL only; upstream also
    // raced a BIP-353 DNS lookup through a DNS-over-HTTPS resolver (D54).
    test("resolves a Lightning address through LNURL only", async () => {
        const controller = new AbortController();
        isLnurlMock.mockReturnValue(true);
        fetchLnurlMock.mockResolvedValue("lnbc1fromlnurl");

        const result = await resolveInvoice("user@example.com", 1000, {
            signal: controller.signal,
            timeoutMs: 20,
        });

        expect(result.invoice).toBe("lnbc1fromlnurl");
        expect(result.type).toBe(InvoiceType.Bolt11);
        expect(fetchLnurlMock).toHaveBeenCalledWith("user@example.com", 1000, {
            signal: controller.signal,
            timeoutMs: 20,
        });
    });

    test("passes an LnurlAmountError through for a Lightning address", async () => {
        isLnurlMock.mockReturnValue(true);
        fetchLnurlMock.mockRejectedValue(
            new LnurlAmountError(LnurlAmountErrorKind.Min, 5000),
        );

        await expect(
            resolveInvoice("user@example.com", 1),
        ).rejects.toBeInstanceOf(LnurlAmountError);

        await expect(
            resolveInvoice("user@example.com", 1),
        ).rejects.toMatchObject({
            message: "minAmount",
            cause: 5000,
            kind: LnurlAmountErrorKind.Min,
        });
    });

    test("trims whitespace and strips an uppercase lightning: prefix before routing", async () => {
        isBolt12OfferMock.mockReturnValue(true);
        fetchBolt12InvoiceMock.mockResolvedValue({ invoice: "lni1offerinv" });

        const result = await resolveInvoice("  LIGHTNING:LNO1OFFER  ", 1000);

        // The prefix check lowercases, but the slice keeps the original
        // casing, so only "LIGHTNING:" is removed.
        expect(isBolt12OfferMock).toHaveBeenCalledWith("LNO1OFFER");
        expect(fetchBolt12InvoiceMock).toHaveBeenCalledWith("LNO1OFFER", 1000, {
            signal: undefined,
            timeoutMs: undefined,
        });
        expect(validateInvoiceForOfferMock).toHaveBeenCalledWith(
            "LNO1OFFER",
            "lni1offerinv",
        );
        expect(result).toEqual({
            invoice: "lni1offerinv",
            type: InvoiceType.Bolt12,
        });
    });

    test("rejects when the input classifies as nothing and decodeInvoice throws", async () => {
        decodeInvoiceMock.mockImplementation(() => {
            throw new Error("invalid invoice");
        });

        await expect(resolveInvoice("garbage", 1000)).rejects.toThrow(
            "invalid invoice",
        );
        expect(fetchLnurlMock).not.toHaveBeenCalled();
        expect(fetchBolt12InvoiceMock).not.toHaveBeenCalled();
    });

    test("rejects a cross-network BOLT11 invoice without decoding it", async () => {
        // The configured network defaults to mainnet; "lntb" is testnet.
        await expect(resolveInvoice("lntb1abc", 1000)).rejects.toThrow(
            "invalid invoice",
        );
        expect(decodeInvoiceMock).not.toHaveBeenCalled();
    });

    test("rejects without returning an invoice when offer validation fails", async () => {
        isBolt12OfferMock.mockReturnValue(true);
        fetchBolt12InvoiceMock.mockResolvedValue({ invoice: "lni1offerinv" });
        validateInvoiceForOfferMock.mockImplementation(() => {
            throw new Error("offer mismatch");
        });

        await expect(resolveInvoice("lno1offer", 1000)).rejects.toThrow(
            "offer mismatch",
        );
        expect(fetchBolt12InvoiceMock).toHaveBeenCalledWith("lno1offer", 1000, {
            signal: undefined,
            timeoutMs: undefined,
        });
        expect(validateInvoiceForOfferMock).toHaveBeenCalledWith(
            "lno1offer",
            "lni1offerinv",
        );

        // Avoid leaking the throwing implementation into later tests.
        validateInvoiceForOfferMock.mockReset();
    });

    test("passes the caller signal through unchanged outside the race", async () => {
        const controller = new AbortController();
        isLnurlMock.mockReturnValue(true);
        fetchLnurlMock.mockResolvedValue("lnbc1fromlnurl");

        await resolveInvoice("lnurl1abc", 1000, {
            signal: controller.signal,
        });

        expect(fetchLnurlMock).toHaveBeenCalledWith("lnurl1abc", 1000, {
            signal: controller.signal,
            timeoutMs: undefined,
        });
    });

    test("forwards a custom timeoutMs to a plain LNURL fetch", async () => {
        isLnurlMock.mockReturnValue(true);
        fetchLnurlMock.mockResolvedValue("lnbc1fromlnurl");

        await resolveInvoice("lnurl1abc", 1000, { timeoutMs: 5 });

        expect(fetchLnurlMock).toHaveBeenCalledWith("lnurl1abc", 1000, {
            signal: undefined,
            timeoutMs: 5,
        });
    });

    test("rejects an '@' string that is neither an LNURL nor an invoice", async () => {
        isLnurlMock.mockReturnValue(false);

        await expect(resolveInvoice("weird@thing", 1000)).rejects.toThrow(
            "invalid invoice",
        );
        expect(decodeInvoiceMock).not.toHaveBeenCalled();
        expect(fetchLnurlMock).not.toHaveBeenCalled();
    });

    test("passes a plain BOLT12 (lni) invoice through with the Bolt12 type", async () => {
        const result = await resolveInvoice("lni1plain", 1000);

        expect(result).toEqual({
            invoice: "lni1plain",
            type: InvoiceType.Bolt12,
        });
        expect(fetchBolt12InvoiceMock).not.toHaveBeenCalled();
        expect(fetchLnurlMock).not.toHaveBeenCalled();
    });
});
