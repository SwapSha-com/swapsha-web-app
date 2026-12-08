import {
    constructRequestOptions,
    defaultTimeoutDuration,
} from "../src/helper.ts";

describe("constructRequestOptions", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    test("default timeout aborts opts.signal with the exact reason shape", () => {
        const { opts } = constructRequestOptions();

        const signal = opts.signal as AbortSignal;
        expect(signal).toBeInstanceOf(AbortSignal);
        expect(signal.aborted).toBe(false);

        vi.advanceTimersByTime(defaultTimeoutDuration);

        expect(signal.aborted).toBe(true);
        expect(signal.reason).toEqual({ reason: "Request timed out" });
    });

    test("clearTimeout before advancing keeps the signal un-aborted", () => {
        const { opts, requestTimeout } = constructRequestOptions();

        const signal = opts.signal as AbortSignal;
        expect(signal.aborted).toBe(false);

        clearTimeout(requestTimeout);
        vi.advanceTimersByTime(defaultTimeoutDuration);

        expect(signal.aborted).toBe(false);
        expect(signal.reason).toBeUndefined();
    });

    test("caller-supplied signal overrides the controller signal and merges other fields", () => {
        const externalController = new AbortController();
        const externalSignal = externalController.signal;

        const { opts } = constructRequestOptions({
            method: "POST",
            headers: { Accept: "application/json" },
            signal: externalSignal,
        });

        expect(opts.signal).toBe(externalSignal);
        expect(opts.method).toBe("POST");
        expect(opts.headers).toEqual({ Accept: "application/json" });

        vi.advanceTimersByTime(defaultTimeoutDuration);
        expect(externalSignal.aborted).toBe(false);
        expect((opts.signal as AbortSignal).aborted).toBe(false);
    });

    test("custom timeout argument governs the abort timing", () => {
        const { opts } = constructRequestOptions({}, 500);

        const signal = opts.signal as AbortSignal;

        vi.advanceTimersByTime(499);
        expect(signal.aborted).toBe(false);

        vi.advanceTimersByTime(1);
        expect(signal.aborted).toBe(true);
        expect(signal.reason).toEqual({ reason: "Request timed out" });
    });
});
