import {
    type BoltzSwapsConfigInput,
    getBoltzSwapsConfig,
    setBoltzSwapsConfig,
} from "boltz-swaps/config";
import { afterEach, describe, expect, test } from "vitest";

describe("boltz-swaps config defaults", () => {
    afterEach(() => {
        setBoltzSwapsConfig({});
    });

    // SwapSha: no default provider; an empty base URL means the page's own
    // origin.
    test("defaults the API URL to the page's origin", () => {
        setBoltzSwapsConfig({});

        expect(getBoltzSwapsConfig().boltzApiUrl).toBe("");
    });

    test("allows overriding the API URL", () => {
        setBoltzSwapsConfig({ boltzApiUrl: "https://provider.example" });

        expect(getBoltzSwapsConfig().boltzApiUrl).toBe(
            "https://provider.example",
        );
    });

    test("re-reads a live API URL getter on every call", () => {
        let current = "https://first.example";
        const input: BoltzSwapsConfigInput = {
            get boltzApiUrl() {
                return current;
            },
        };
        setBoltzSwapsConfig(input);

        expect(getBoltzSwapsConfig().boltzApiUrl).toBe("https://first.example");

        current = "https://second.example";

        expect(getBoltzSwapsConfig().boltzApiUrl).toBe(
            "https://second.example",
        );
    });
});
