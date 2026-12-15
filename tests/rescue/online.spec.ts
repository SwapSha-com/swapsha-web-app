import { describe, expect, test } from "vitest";

import { type OwnNodes, makeOnlineHelp } from "../../src/rescue/online";

// B5 stage 2b (D68): the rescue form's use of the install's own nodes, with
// stand-ins for the nodes

const txid = "ab".repeat(32);
const address =
    "bc1pexampleexampleexampleexampleexampleexampleexampleexampleqq";

const nodes = (over: Partial<OwnNodes> = {}) => {
    const asked: string[] = [];
    const all: OwnNodes = {
        scan: (asset, at) => {
            asked.push(`scan ${asset} ${at}`);
            return Promise.resolve([
                {
                    txid,
                    vout: 1,
                    value: 50_000,
                    status: { confirmed: true, block_height: 980_100 },
                },
            ]);
        },
        transaction: (asset, id, height) => {
            asked.push(`transaction ${asset} ${id} ${String(height)}`);
            return Promise.resolve(" 0200beef\n");
        },
        height: () => Promise.resolve(980_300),
        feeRate: () => Promise.resolve(3.2),
        send: (asset, hex) => {
            asked.push(`send ${asset} ${hex}`);
            return Promise.resolve(txid);
        },
        ...over,
    };
    return { asked, help: makeOnlineHelp(all, () => "the browser's words") };
};

describe("makeOnlineHelp (D68)", () => {
    test("finds a lockup: scans the address, then asks for the transaction by its block", async () => {
        const { asked, help } = nodes();

        expect(await help.findLockup("SHA256", address)).toEqual("0200beef");
        expect(asked).toEqual([
            `scan SHA256 ${address}`,
            `transaction SHA256 ${txid} 980100`,
        ]);
    });

    test("takes the larger amount when the address was paid twice", async () => {
        const other = "cd".repeat(32);
        const { asked, help } = nodes({
            scan: () =>
                Promise.resolve([
                    {
                        txid,
                        vout: 0,
                        value: 1_000,
                        status: { confirmed: true, block_height: 1 },
                    },
                    {
                        txid: other,
                        vout: 3,
                        value: 50_000,
                        status: { confirmed: true, block_height: 2 },
                    },
                ]),
        });

        await help.findLockup("BTC", address);
        expect(asked).toEqual([`transaction BTC ${other} 2`]);
    });

    test("says so when the node sees no coins there", async () => {
        const { help } = nodes({ scan: () => Promise.resolve([]) });

        await expect(help.findLockup("BTC", address)).rejects.toThrow(
            "Your Bitcoin (BLAKE2b) node sees no unspent coins at that address.",
        );
    });

    test("says so when the node cannot give the transaction", async () => {
        const { help } = nodes({
            transaction: () => Promise.resolve(undefined),
        });

        await expect(help.findLockup("SHA256", address)).rejects.toThrow(
            `Your Spamcoin (SHA-256) node found the coins in transaction ${txid} but could not give the transaction itself.`,
        );
    });

    test("passes the node's own words on when the scan fails", async () => {
        const { help } = nodes({
            scan: () =>
                Promise.reject(
                    new Error("Your SHA-256 node is not in sync: 3 behind."),
                ),
        });

        await expect(help.findLockup("SHA256", address)).rejects.toThrow(
            "Your SHA-256 node is not in sync: 3 behind.",
        );
    });

    test("hands the rest through: height, fee rate, sending, the browser's key", async () => {
        const { asked, help } = nodes();

        expect(await help.height("BTC")).toEqual(980_300);
        expect(await help.feeRate?.("BTC")).toEqual(3.2);
        expect(await help.send("BTC", "0200")).toEqual(txid);
        expect(asked).toEqual(["send BTC 0200"]);
        expect(help.ownKey?.()).toEqual("the browser's words");
    });
});
