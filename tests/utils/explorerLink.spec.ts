import { config } from "../../src/config";
import { BTC, SHA256 } from "../../src/consts/Assets";
import { blockExplorerLink } from "../../src/utils/explorerLink";

describe("blockExplorerLink", () => {
    const original = structuredClone(config.assets);

    afterEach(() => {
        config.assets = structuredClone(original);
    });

    test("no link when the asset has no explorer configured", () => {
        expect(blockExplorerLink(SHA256, true, "txid")).toBeUndefined();
    });

    test("links transactions and addresses on a configured explorer", () => {
        config.assets = {
            ...config.assets,
            [BTC]: {
                ...config.assets![BTC],
                blockExplorerUrl: {
                    id: "esplora" as never,
                    normal: "https://explorer.example",
                },
            },
        };

        expect(blockExplorerLink(BTC, true, "txid")).toEqual(
            "https://explorer.example/tx/txid",
        );
        expect(blockExplorerLink(BTC, false, "addr")).toEqual(
            "https://explorer.example/address/addr",
        );
    });
});
