import { render, screen } from "@solidjs/testing-library";

import AmountDenominator from "../../src/components/AmountDenominator";
import { Denomination } from "../../src/consts/Enums";

describe("AmountDenominator", () => {
    test.each([Denomination.Btc, Denomination.Sat])(
        "renders %s as an icon denominator",
        (value) => {
            const { container } = render(() => (
                <AmountDenominator class="extra" value={value} />
            ));

            const icon = container.querySelector(".denominator.extra");
            expect(icon).not.toBeNull();
            expect(icon).toHaveAttribute("data-denominator", value);
        },
    );

    test("draws the sign in the colour of the coin it is given", () => {
        const { container } = render(() => (
            <>
                <AmountDenominator value={Denomination.Sat} asset="BTC" />
                <AmountDenominator value={Denomination.Sat} asset="SHA256" />
                <AmountDenominator value={Denomination.Sat} />
            </>
        ));
        const signs = container.querySelectorAll(".denominator");
        expect(signs[0]).toHaveAttribute("data-coin", "BTC");
        expect(signs[1]).toHaveAttribute("data-coin", "SHA256");
        expect(signs[2]).not.toHaveAttribute("data-coin");
    });

    test("renders unsupported denominators as text", () => {
        render(() => <AmountDenominator value="sats" />);

        const text = screen.getByText("sats");
        expect(text).toHaveClass("denominator-text");
        expect(text).not.toHaveClass("denominator-text-symbol");
    });
});
