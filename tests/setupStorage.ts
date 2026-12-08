// Node 25 and later have their own localStorage, which stays undefined unless
// node is started with --localstorage-file, and it hides the one jsdom
// provides. Point the storage globals back at jsdom's before anything (such
// as localforage) checks for them. This runs before tests/setup.ts.
type JsdomGlobal = { jsdom?: { window: Window } };

const dom = (globalThis as JsdomGlobal).jsdom;

if (dom !== undefined) {
    for (const key of ["localStorage", "sessionStorage"] as const) {
        const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
        if (descriptor === undefined || descriptor.configurable === true) {
            Object.defineProperty(globalThis, key, {
                configurable: true,
                enumerable: true,
                value: dom.window[key],
                writable: true,
            });
        }
    }
}
