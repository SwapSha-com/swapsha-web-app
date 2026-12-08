import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import type * as SolidRouter from "@solidjs/router";
import { render, screen, waitFor } from "@solidjs/testing-library";
import { vi } from "vitest";

import dict from "../../src/i18n/i18n";
import ClaimRescue, { verifyClaimPreimage } from "../../src/pages/ClaimRescue";
import { TestComponent, contextWrapper } from "../helper";

const swapId = "claimRescueSwap";

vi.mock("@solidjs/router", async () => {
    const actual = await vi.importActual<typeof SolidRouter>("@solidjs/router");
    return {
        ...actual,
        useParams: () => ({ id: swapId }),
    };
});

describe("ClaimRescue", () => {
    test("verifies a rescue-derived claim preimage against the restored hash", () => {
        const preimage = Uint8Array.from({ length: 32 }, (_, index) => index);
        const expectedHash = hex.encode(sha256(preimage));

        expect(() =>
            verifyClaimPreimage(preimage, `0x${expectedHash.toUpperCase()}`),
        ).not.toThrow();
        expect(() => verifyClaimPreimage(preimage, "00".repeat(32))).toThrow(
            "derived claim preimage does not match restored swap",
        );
    });

    test("renders the error UI without crashing when the swap cannot be constructed", async () => {
        // No rescue file in the default context, so the fetcher throws
        render(
            () => (
                <>
                    <TestComponent />
                    <ClaimRescue />
                </>
            ),
            { wrapper: contextWrapper },
        );

        await waitFor(() => {
            expect(
                screen.getByText(
                    dict.en.failed_get_swap.replace("{{ id }}", swapId),
                ),
            ).toBeInTheDocument();
        });
        expect(screen.getByText(dict.en.error)).toBeInTheDocument();

        // Reading an errored resource rethrows; the binding must be state-guarded
        expect(document.querySelector(".frame")).not.toHaveAttribute(
            "data-status",
        );
    });
});
