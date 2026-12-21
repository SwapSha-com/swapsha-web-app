import { fireEvent, render, screen } from "@solidjs/testing-library";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { CheckCoinsForm, askProvider } from "../../src/pages/CheckCoins";
import type { AskCoin, CoinCheckState } from "../../src/utils/coinCheck";

// SwapSha D78: "Check my Spamcoin". The checking itself is tested in
// tests/utils/coinCheck.spec.ts; here, what the page asks and what it says.

const { scan, fetcher } = vi.hoisted(() => ({
    scan: vi.fn(),
    fetcher: vi.fn(),
}));

vi.mock("../../src/context/Global", () => ({
    useGlobalContext: () => ({
        t: (key: string, values?: Record<string, unknown>) =>
            values === undefined ? key : `${key} ${JSON.stringify(values)}`,
    }),
}));

vi.mock("../../src/components/settings/SettingsCog", () => ({
    default: () => null,
}));

vi.mock("../../src/utils/ownNodes", () => ({
    scanOwnNodeAddress: scan,
}));

vi.mock("../../src/utils/helper", () => ({ fetcher }));

const address = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const proven: CoinCheckState = { state: "proven", reason: "why" };
const tooLong: CoinCheckState = {
    state: "unproven",
    why: "too-long",
    reason: "history too long to check",
};
const utxo = (txid: string, value: number) => ({
    txid,
    vout: 1,
    value,
    status: { confirmed: true, block_height: 1 },
});

const check = (ask: AskCoin) => {
    render(() => <CheckCoinsForm ask={ask} />);
    fireEvent.input(screen.getByTestId("check-coins-address"), {
        target: { value: ` ${address} ` },
    });
    fireEvent.click(screen.getByTestId("check-coins-run"));
    return screen.findByTestId("check-coins-verdict");
};

describe("CheckCoins (D78)", () => {
    beforeEach(() => {
        scan.mockReset();
        fetcher.mockReset();
    });

    test("does not start without an address", () => {
        render(() => <CheckCoinsForm ask={vi.fn()} />);
        const run = screen.getByTestId<HTMLButtonElement>("check-coins-run");
        expect(run.disabled).toEqual(true);

        fireEvent.input(screen.getByTestId("check-coins-address"), {
            target: { value: "not an address" },
        });
        expect(run.disabled).toEqual(true);
        expect(scan).not.toHaveBeenCalled();
    });

    test("finds the coins on the own SHA-256 node and says that they pass", async () => {
        scan.mockResolvedValue([utxo("aa".repeat(32), 70_000)]);
        const ask = vi.fn<AskCoin>().mockResolvedValue(proven);

        const verdict = await check(ask);

        expect(scan).toHaveBeenCalledWith("SHA256", address);
        expect(ask).toHaveBeenCalledWith("aa".repeat(32), 1);
        expect(verdict.getAttribute("data-verdict")).toEqual("all");
        expect(verdict.textContent).toEqual("check_coins_verdict_all");
        expect(screen.getByTestId("check-coins-coin").textContent).toContain(
            "70,000 sats (aaaaaaaa...:1)",
        );
        expect(screen.queryByTestId("check-coins-fix")).toBeNull();
    });

    test("says that exchange coins fail, and how to make them pass", async () => {
        scan.mockResolvedValue([utxo("bb".repeat(32), 50_000)]);

        const verdict = await check(
            vi.fn<AskCoin>().mockResolvedValue(tooLong),
        );

        expect(verdict.getAttribute("data-verdict")).toEqual("none");
        expect(screen.getByTestId("check-coins-coin").textContent).toContain(
            "check_coins_coin_too_long",
        );
        const fix = screen.getByTestId("check-coins-fix").textContent;
        expect(fix).toContain("check_coins_fix_1");
        expect(screen.queryByTestId("check-coins-fix-have")).toBeNull();
        expect(fix).toContain("check_coins_fix_2");
        expect(fix).toContain("check_coins_fix_3");
    });

    test("with some coins passing, gives the steps without the first", async () => {
        scan.mockResolvedValue([
            utxo("aa".repeat(32), 70_000),
            utxo("bb".repeat(32), 50_000),
        ]);
        const ask = vi
            .fn<AskCoin>()
            .mockImplementation((txid) =>
                Promise.resolve(txid.startsWith("aa") ? proven : tooLong),
            );

        const verdict = await check(ask);

        expect(verdict.getAttribute("data-verdict")).toEqual("some");
        expect(screen.getAllByTestId("check-coins-coin").length).toEqual(2);
        // Dec 17, the operator's wallet: one coin passed and one did not, and
        // the steps still opened with "get a coin that passes"
        const fix = screen.getByTestId("check-coins-fix").textContent;
        expect(fix).toContain("check_coins_fix_have");
        expect(screen.queryByTestId("check-coins-fix-get")).toBeNull();
        expect(fix).toContain("check_coins_fix_2");
        expect(fix).toContain("check_coins_fix_3");
    });

    test("an address with no coins is said to be empty", async () => {
        scan.mockResolvedValue([]);
        const ask = vi.fn<AskCoin>();

        const verdict = await check(ask);

        expect(verdict.getAttribute("data-verdict")).toEqual("empty");
        expect(ask).not.toHaveBeenCalled();
        expect(screen.queryByTestId("check-coins-fix")).toBeNull();
    });

    test("shows what the node said when it could not look", async () => {
        scan.mockRejectedValue(new Error("Your SHA-256 node is not in sync."));
        render(() => <CheckCoinsForm ask={vi.fn()} />);
        fireEvent.input(screen.getByTestId("check-coins-address"), {
            target: { value: address },
        });
        fireEvent.click(screen.getByTestId("check-coins-run"));

        expect(
            await screen.findByText("Your SHA-256 node is not in sync."),
        ).not.toBeNull();
        expect(screen.queryByTestId("check-coins-result")).toBeNull();
    });

    describe("asking the provider", () => {
        test("asks for the check of the coin on the SHA-256 chain", async () => {
            fetcher.mockResolvedValue(proven);
            expect(await askProvider("cc".repeat(32), 3)).toEqual(proven);
            expect(fetcher).toHaveBeenCalledWith(
                `/v2/chain/SHA256/coin/${"cc".repeat(32)}/check?vout=3`,
            );
        });

        test("a full queue is not an error: the page asks again", async () => {
            fetcher.mockRejectedValue(
                new Error(
                    "Too many checks are waiting. Try again in a minute.",
                ),
            );
            expect(await askProvider("cc".repeat(32), 0)).toBeUndefined();
        });

        test("anything else is", async () => {
            fetcher.mockRejectedValue(new Error("no such chain"));
            await expect(askProvider("cc".repeat(32), 0)).rejects.toThrow(
                "no such chain",
            );
        });
    });
});
