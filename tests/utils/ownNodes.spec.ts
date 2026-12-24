import { Explorer } from "boltz-swaps/types";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { config } from "../../src/config";
import { BTC, SHA256 } from "../../src/consts/Assets";
import {
    OwnNodeError,
    getOwnNodeFeeRate,
    getOwnNodeHeight,
    getOwnNodeOutput,
    getOwnNodeTransaction,
    hasOwnNode,
    ownNodeUrl,
    scanOwnNodeAddress,
    scanPollMs,
    sendOwnNodeTransaction,
} from "../../src/utils/ownNodes";

// SwapSha B4 (D67): the page asks the install's own nodes, through the
// client service under /chain/

const base = "https://start9.example/chain/SHA256";
const txid = "ab".repeat(32);
const notInSync = "Your SHA-256 node is not in sync: it is 10 blocks behind.";

const fetchMock =
    vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

const json = (status: number, body: unknown) =>
    Promise.resolve(
        new Response(JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json" },
        }),
    );
const text = (status: number, body: string) =>
    Promise.resolve(
        new Response(body, {
            status,
            headers: { "content-type": "text/plain; charset=utf-8" },
        }),
    );

const asked = () => fetchMock.mock.calls.map(([url]) => url);

describe("ownNodes (D67)", () => {
    const configured = {
        [BTC]: config.assets![BTC].blockExplorerApis,
        [SHA256]: config.assets![SHA256].blockExplorerApis,
    };

    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
        config.assets![BTC].blockExplorerApis = undefined;
        config.assets![SHA256].blockExplorerApis = [
            { id: Explorer.Esplora, normal: base },
        ];
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        config.assets![BTC].blockExplorerApis = configured[BTC];
        config.assets![SHA256].blockExplorerApis = configured[SHA256];
    });

    test("knows which coins have an own node set up", () => {
        expect(ownNodeUrl(SHA256)).toEqual(base);
        expect(hasOwnNode(SHA256)).toBe(true);
        expect(ownNodeUrl(BTC)).toBeUndefined();
        expect(hasOwnNode(BTC)).toBe(false);
    });

    describe("height", () => {
        test("reads the height", async () => {
            fetchMock.mockReturnValue(text(200, "979855"));

            expect(await getOwnNodeHeight(SHA256)).toEqual(979_855);
            expect(asked()).toEqual([`${base}/blocks/tip/height`]);
        });

        test("a node not in sync is an error that names it", async () => {
            fetchMock.mockReturnValue(
                json(503, { error: notInSync, node: "SHA256" }),
            );

            const error = await getOwnNodeHeight(SHA256).catch(
                (e: unknown) => e,
            );
            expect(error).toBeInstanceOf(OwnNodeError);
            expect((error as OwnNodeError).message).toEqual(notInSync);
            expect((error as OwnNodeError).status).toEqual(503);
        });

        test("a service that does not answer is an error, not a height", async () => {
            fetchMock.mockRejectedValue(new Error("Failed to fetch"));
            await expect(getOwnNodeHeight(SHA256)).rejects.toThrow(
                /node service is not answering/,
            );

            // the web server in front of it answering in its place
            fetchMock.mockReturnValue(text(502, "<html>Bad Gateway</html>"));
            await expect(getOwnNodeHeight(SHA256)).rejects.toThrow(
                /node service is not answering/,
            );

            fetchMock.mockReturnValue(text(200, "not a height"));
            await expect(getOwnNodeHeight(SHA256)).rejects.toBeInstanceOf(
                OwnNodeError,
            );
        });

        test("a coin without an own node is an error", async () => {
            await expect(getOwnNodeHeight(BTC)).rejects.toBeInstanceOf(
                OwnNodeError,
            );
            expect(fetchMock).not.toHaveBeenCalled();
        });
    });

    describe("output", () => {
        const output = {
            txid,
            vout: 1,
            value: 49_445,
            scriptPubKey: "5120aa",
            confirmations: 1,
            height: 985_830,
        };

        test("reads a confirmed output", async () => {
            fetchMock.mockReturnValue(json(200, output));

            expect(await getOwnNodeOutput(SHA256, txid, 1)).toEqual(output);
            expect(asked()).toEqual([`${base}/tx/${txid}/out/1`]);
        });

        test("counts the mempool only when asked", async () => {
            fetchMock.mockReturnValue(
                json(200, { ...output, confirmations: 0, height: null }),
            );

            await getOwnNodeOutput(SHA256, txid, 0, true);
            expect(asked()).toEqual([`${base}/tx/${txid}/out/0?mempool=1`]);
        });

        test("an output the node does not have is undefined", async () => {
            fetchMock.mockReturnValue(
                json(404, {
                    error: "The node has no unspent output by that name.",
                }),
            );

            expect(await getOwnNodeOutput(SHA256, txid, 0)).toBeUndefined();
        });

        test("a node not in sync is an error, not a missing output", async () => {
            fetchMock.mockReturnValue(
                json(503, { error: notInSync, node: "SHA256" }),
            );

            await expect(getOwnNodeOutput(SHA256, txid, 0)).rejects.toThrow(
                notInSync,
            );
        });
    });

    describe("transaction", () => {
        test("reads the raw transaction, also one that is all digits", async () => {
            fetchMock.mockReturnValue(text(200, "0200000001"));
            expect(await getOwnNodeTransaction(SHA256, txid)).toEqual(
                "0200000001",
            );
            expect(asked()).toEqual([`${base}/tx/${txid}/hex`]);

            fetchMock.mockReturnValue(text(200, "1234"));
            expect(await getOwnNodeTransaction(SHA256, txid)).toEqual("1234");
        });

        test("names the block's height for a node without an index", async () => {
            fetchMock.mockReturnValue(text(200, "0200"));

            await getOwnNodeTransaction(SHA256, txid, 979_854);
            expect(asked()).toEqual([`${base}/tx/${txid}/hex?height=979854`]);
        });

        test("a transaction the node cannot look up is undefined", async () => {
            fetchMock.mockReturnValue(
                json(404, {
                    error: "The node cannot look this transaction up.",
                }),
            );

            expect(await getOwnNodeTransaction(SHA256, txid)).toBeUndefined();
        });
    });

    describe("scan", () => {
        const address = "bc1qexampleaddress";
        const utxos = [
            {
                txid,
                vout: 0,
                value: 50_000,
                status: { confirmed: true, block_height: 979_854 },
            },
        ];
        const scanning = { scanning: true, progress: 40, waiting: 0 };

        test("asks until the scan is done", async () => {
            fetchMock
                .mockReturnValueOnce(json(202, scanning))
                .mockReturnValueOnce(json(429, { error: "Too many scans" }))
                .mockReturnValueOnce(json(200, utxos));
            const wait = vi.fn(() => Promise.resolve());

            expect(await scanOwnNodeAddress(SHA256, address, wait)).toEqual(
                utxos,
            );
            expect(asked()).toEqual(
                Array(3).fill(`${base}/address/${address}/utxo`),
            );
            expect(wait).toHaveBeenCalledTimes(2);
            expect(wait).toHaveBeenCalledWith(scanPollMs);
        });

        test("a failed scan is an error", async () => {
            fetchMock.mockReturnValue(
                json(502, {
                    error: "The scan of your node failed: Scan already in progress",
                }),
            );

            await expect(
                scanOwnNodeAddress(SHA256, address, () => Promise.resolve()),
            ).rejects.toThrow(/Scan already in progress/);
        });

        test("runs one scan of a chain at a time", async () => {
            let release!: () => void;
            const held = new Promise<void>((resolve) => {
                release = resolve;
            });
            fetchMock
                .mockReturnValueOnce(json(202, scanning))
                .mockReturnValueOnce(json(200, utxos))
                .mockReturnValueOnce(json(200, []));

            const first = scanOwnNodeAddress(SHA256, "first", () => held);
            const second = scanOwnNodeAddress(SHA256, "second", () =>
                Promise.resolve(),
            );

            await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
            // the second has not asked while the first is still running
            expect(asked()).toEqual([`${base}/address/first/utxo`]);

            release();
            expect(await first).toEqual(utxos);
            expect(await second).toEqual([]);
            expect(asked()[2]).toEqual(`${base}/address/second/utxo`);
        });
    });

    // B5 stage 2b (D68): the rescue form sends through the own node
    describe("fee rate", () => {
        test("reads the rate the node gives", async () => {
            fetchMock.mockReturnValue(
                json(200, { 1: 3.2, 2: 3.2, 3: 3.2, 4: 3.2, 5: 3.2, 6: 3.2 }),
            );

            expect(await getOwnNodeFeeRate(SHA256)).toEqual(3.2);
            expect(asked()).toEqual([`${base}/fee-estimates`]);
        });

        test("no rate is an error, not a number", async () => {
            fetchMock.mockReturnValue(
                json(502, { error: "Your SHA-256 node gave no fee rate." }),
            );
            await expect(getOwnNodeFeeRate(SHA256)).rejects.toThrow(
                "Your SHA-256 node gave no fee rate.",
            );

            fetchMock.mockReturnValue(json(200, {}));
            await expect(getOwnNodeFeeRate(SHA256)).rejects.toBeInstanceOf(
                OwnNodeError,
            );
        });

        // Third review, P4 (Dec 20)
        test.each([
            [1.5, 1.5],
            [undefined, undefined],
            ["1.5", undefined],
            [0, undefined],
            [-1, undefined],
        ])(
            "the error carries the node's minimum when it gives one: %s",
            async (minimum, expected) => {
                fetchMock.mockReturnValue(
                    json(502, { error: "no fee rate", minimum }),
                );
                await expect(getOwnNodeFeeRate(SHA256)).rejects.toMatchObject({
                    status: 502,
                    minimumFeeRate: expected,
                });
            },
        );
    });

    describe("sending a transaction", () => {
        const signed = "0200000001" + "cd".repeat(80);

        test("posts the hex and gives the transaction's id", async () => {
            fetchMock.mockReturnValue(text(200, `${txid}\n`));

            expect(await sendOwnNodeTransaction(SHA256, signed)).toEqual(txid);
            expect(fetchMock.mock.calls.length).toEqual(1);
            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toEqual(`${base}/tx`);
            expect(init?.method).toEqual("POST");
            expect(init?.body).toEqual(signed);
        });

        test("gives the node's own reason when it turns the transaction down", async () => {
            fetchMock.mockReturnValue(json(400, { error: "non-final" }));

            const error = await sendOwnNodeTransaction(SHA256, signed).catch(
                (e: unknown) => e,
            );
            expect(error).toBeInstanceOf(OwnNodeError);
            expect((error as OwnNodeError).message).toEqual("non-final");
            expect((error as OwnNodeError).status).toEqual(400);
        });

        test("an answer that is no transaction id is an error", async () => {
            fetchMock.mockReturnValue(text(200, "ok"));
            await expect(
                sendOwnNodeTransaction(SHA256, signed),
            ).rejects.toBeInstanceOf(OwnNodeError);
        });
    });
});
