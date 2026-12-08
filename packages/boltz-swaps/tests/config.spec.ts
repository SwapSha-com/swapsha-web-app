import {
    type BoltzSwapsConfigInput,
    getBoltzSwapsConfig,
    getDnsOverHttps,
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
});

describe("getDnsOverHttps", () => {
    afterEach(() => {
        setBoltzSwapsConfig({});
    });

    test("defaults to the Cloudflare DNS-over-HTTPS resolver", () => {
        setBoltzSwapsConfig({});

        expect(getDnsOverHttps()).toBe("https://1.1.1.1/dns-query");
    });

    test("returns a configured override", () => {
        setBoltzSwapsConfig({
            dnsOverHttps: "https://doh.example/dns-query",
        });

        expect(getDnsOverHttps()).toBe("https://doh.example/dns-query");
    });

    test("keeps an empty-string override (nullish coalescing, not truthiness)", () => {
        setBoltzSwapsConfig({ dnsOverHttps: "" });

        expect(getDnsOverHttps()).toBe("");
    });

    test("re-reads a live getter on every call", () => {
        let current = "https://first.example/dns-query";
        const input: BoltzSwapsConfigInput = {
            get dnsOverHttps() {
                return current;
            },
        };
        setBoltzSwapsConfig(input);

        expect(getDnsOverHttps()).toBe("https://first.example/dns-query");

        current = "https://second.example/dns-query";

        expect(getDnsOverHttps()).toBe("https://second.example/dns-query");
    });
});
