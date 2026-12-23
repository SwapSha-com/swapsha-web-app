// The second reviewer's finding A; the operator's choice of Dec 22: a chain
// swap's price stands for 20 minutes. A payment the provider first sees
// later is not swapped at that price; it comes back by refund. The backend
// holds the same number (lib/blake2b/QuoteDeadline.ts, QUOTE_MINUTES).
export const quoteMinutes = 20;

/** The time by which the provider must have seen the payment */
export const quoteDeadline = (madeAt: number): Date =>
    new Date(madeAt + quoteMinutes * 60_000);

/** The deadline as the person's own clock shows it, hours and minutes */
export const formatQuoteDeadline = (madeAt: number): string =>
    quoteDeadline(madeAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
    });
