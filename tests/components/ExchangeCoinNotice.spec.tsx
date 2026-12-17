import { render, screen } from "@solidjs/testing-library";
import { describe, expect, test, vi } from "vitest";

import ExchangeCoinNotice from "../../src/components/ExchangeCoinNotice";
import { BTC, LN, SHA256 } from "../../src/consts/Assets";

// SwapSha D18, D63: the warning about Spamcoin that came from an exchange

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string) => key,
    }),
}));

describe("ExchangeCoinNotice (D63)", () => {
    test("warns someone who is about to pay with Spamcoin", () => {
        render(() => <ExchangeCoinNotice asset={SHA256} />);

        const notice = screen.getByTestId("exchange-coin-notice");
        expect(notice.textContent).toContain("exchange_coin_notice_title");
        expect(notice.textContent).toContain("exchange_coin_notice");
    });

    // D78: and offers the check that tells them before they pay
    test("leads to the check of their Spamcoin", () => {
        render(() => <ExchangeCoinNotice asset={SHA256} />);

        const link = screen.getByTestId("check-coins-open");
        expect(link.getAttribute("href")).toEqual("/check-coins");
        expect(link.textContent).toEqual("check_coins_open");
    });

    test.each([BTC, LN])("says nothing when paying with %s", (asset) => {
        render(() => <ExchangeCoinNotice asset={asset} />);

        expect(screen.queryByTestId("exchange-coin-notice")).toBeNull();
    });
});
