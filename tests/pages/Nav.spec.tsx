import { render, screen } from "@solidjs/testing-library";

import Nav from "../../src/components/Nav";
import { contextWrapper } from "../helper";

describe("Nav", () => {
    test.each`
        network      | label
        ${"testnet"} | ${"TESTNET4"}
        ${"regtest"} | ${"REGTEST"}
        ${"random"}  | ${"RANDOM"}
    `("should show $label on network $network", ({ network, label }) => {
        render(() => <Nav network={network as string} />, {
            wrapper: contextWrapper,
        });

        const networkLabel = screen.queryAllByText(label as string);
        expect(networkLabel.length).toBe(1);
    });

    test("should not show network on mainnet", () => {
        const network = "mainnet";

        render(() => <Nav network={network} />, { wrapper: contextWrapper });

        const networkLabel = screen.queryAllByText(network);
        expect(networkLabel.length).toBe(0);
    });
});
