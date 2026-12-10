import {
    BTC,
    LN,
    SHA256,
    getAssetChain,
    getAssetDisplaySymbol,
    getAssetLabel,
    getAssetName,
} from "../../src/consts/Assets";

// SwapSha (D62): users see Spamcoin, ticker SPM, on the SHA-256 chain and
// Bitcoin on the BLAKE2b chain; SHA256 stays the internal symbol.
describe("Assets", () => {
    test.each`
        asset     | ticker
        ${SHA256} | ${"SPM"}
        ${BTC}    | ${"BTC"}
        ${LN}     | ${"LN"}
    `("$asset has the ticker $ticker", ({ asset, ticker }) => {
        expect(getAssetDisplaySymbol(asset)).toEqual(ticker);
    });

    test.each`
        asset     | name
        ${SHA256} | ${"Spamcoin"}
        ${BTC}    | ${"Bitcoin"}
        ${LN}     | ${"LN"}
    `("$asset is named $name", ({ asset, name }) => {
        expect(getAssetName(asset)).toEqual(name);
    });

    test.each`
        asset     | label
        ${SHA256} | ${"Spamcoin (SHA-256)"}
        ${BTC}    | ${"Bitcoin (BLAKE2b)"}
        ${LN}     | ${"LN"}
    `("$asset reads $label", ({ asset, label }) => {
        expect(getAssetLabel(asset)).toEqual(label);
    });

    test("Lightning shows no chain next to its name", () => {
        expect(getAssetChain(LN)).toBeNull();
        expect(getAssetChain(SHA256)).toEqual("SHA-256");
        expect(getAssetChain(BTC)).toEqual("BLAKE2b");
    });

    test("no user-facing label says SHAcoin or calls the SHA-256 chain Bitcoin", () => {
        for (const label of [
            getAssetLabel(SHA256),
            getAssetName(SHA256),
            getAssetDisplaySymbol(SHA256),
        ]) {
            expect(label).not.toMatch(/SHAcoin|Bitcoin|BTC/);
        }
    });
});
