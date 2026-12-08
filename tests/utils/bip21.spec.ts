import { encodeBip21 } from "../../src/utils/bip21";

// SwapSha D58: the page's own bitcoin: link for a SHA256 lockup when the
// provider sends none
describe("encodeBip21", () => {
    const address =
        "bc1pgh7rg09n0wxgyuldq9se5eqyuj5ugpkjsu6uw3ycwxujhtv9u9esexx5q2";

    test.each`
        amount         | link
        ${60_000}      | ${`bitcoin:${address}?amount=0.0006`}
        ${123_456_789} | ${`bitcoin:${address}?amount=1.23456789`}
        ${1}           | ${`bitcoin:${address}?amount=0.00000001`}
        ${0}           | ${`bitcoin:${address}`}
    `("writes $amount sats as $link", ({ amount, link }) => {
        expect(encodeBip21(address, amount as number)).toEqual(link);
    });

    test("matches the provider's link for the same lockup (backend 0067)", () => {
        // PaymentRequestUtils.encodeBip21('SHA256', address, 60000)
        expect(encodeBip21(address, 60_000)).toEqual(
            `bitcoin:${address}?amount=0.0006`,
        );
    });
});
