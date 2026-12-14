import * as child from "child_process";
import path from "path";
import { defineConfig } from "vite";

// SwapSha B5 stage 2 (blueprint D68): the build of the offline rescue page,
// apart from the swap page's. build-rescue.mjs runs it, then puts the one
// script it gives into rescue.html and checks the result.
//
// No plugins, on purpose. The page's program is plain TypeScript, and what
// it signs with (boltz-core, @scure, @noble) asks nothing of node, so there
// is no node stand-in to bring along and no framework. What is not in the
// build cannot ask the network for anything.

const commitHash = (() => {
    try {
        return child.execSync("git rev-parse --short HEAD").toString().trim();
    } catch {
        return "";
    }
})();

export default defineConfig({
    root: __dirname,
    base: "./",
    publicDir: false,
    resolve: {
        conditions: ["source", "browser", "module", "import", "default"],
    },
    build: {
        outDir: "dist/rescue-build",
        emptyOutDir: true,
        sourcemap: false,
        // The preload helper vite would add asks the network for scripts
        modulePreload: false,
        cssCodeSplit: false,
        rollupOptions: {
            input: path.resolve(__dirname, "rescue.html"),
        },
    },
    define: {
        __GIT_COMMIT__: `"${commitHash}"`,
    },
});
