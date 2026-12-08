import { networkLabel, parseNetwork } from "../../src/configs/network";

describe("parseNetwork", () => {
    test.each`
        value          | network
        ${undefined}   | ${"mainnet"}
        ${""}          | ${"mainnet"}
        ${"mainnet"}   | ${"mainnet"}
        ${"testnet4"}  | ${"testnet"}
        ${"testnet"}   | ${"testnet"}
        ${" Testnet4"} | ${"testnet"}
        ${"regtest"}   | ${"regtest"}
    `("reads $value as $network", ({ value, network }) => {
        expect(parseNetwork(value as string | undefined)).toBe(network);
    });

    test.each(["testnet3", "signet", "main", "bitcoin"])(
        "refuses %s instead of falling back to mainnet",
        (value) => {
            expect(() => parseNetwork(value)).toThrow(
                "VITE_SWAPSHA_NETWORK must be mainnet, testnet4 or regtest",
            );
        },
    );
});

describe("networkLabel", () => {
    test("names the test network testnet4", () => {
        expect(networkLabel("testnet")).toBe("TESTNET4");
    });

    test("shows other networks in capitals", () => {
        expect(networkLabel("regtest")).toBe("REGTEST");
    });
});
