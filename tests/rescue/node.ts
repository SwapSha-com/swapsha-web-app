// The swap page's build swaps node's own modules for browser stand-ins
// (vite-plugin-node-polyfills), and it does so in tests too: imported there,
// "fs" is empty and "process" is a stand-in whose folder is "/". These tests
// are about files on disk and a script that node runs, so they ask node
// itself for the real ones.
const node = globalThis.process;

export const fs = node.getBuiltinModule("node:fs");
export const os = node.getBuiltinModule("node:os");
export const path = node.getBuiltinModule("node:path");
export const child = node.getBuiltinModule("node:child_process");

/** The web app's folder: where the tests are run from */
export const root = node.cwd();

/** The node that runs the tests, to run a script with */
export const nodePath = node.execPath;
