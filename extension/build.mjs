import esbuild from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const rootDir = resolve(import.meta.dirname);
const distDir = resolve(rootDir, "dist");

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

await esbuild.build({
  entryPoints: {
    "background/service-worker": resolve(rootDir, "src/background/service-worker.ts"),
    "content/index": resolve(rootDir, "src/content/index.ts"),
    "popup/popup": resolve(rootDir, "src/popup/popup.ts"),
    "options/options": resolve(rootDir, "src/options/options.ts")
  },
  bundle: true,
  outdir: distDir,
  format: "iife",
  target: "chrome120",
  sourcemap: false,
  minify: false
});

const staticCopies = [
  ["manifest.json", "manifest.json"],
  ["icons", "icons"],
  ["src/content/overlay.css", "content/overlay.css"],
  ["src/popup/popup.html", "popup/popup.html"],
  ["src/popup/popup.css", "popup/popup.css"],
  ["src/options/options.html", "options/options.html"],
  ["src/options/options.css", "options/options.css"]
];

for (const [srcRel, dstRel] of staticCopies) {
  cpSync(resolve(rootDir, srcRel), resolve(distDir, dstRel), { recursive: true });
}

console.log("Built AlphaPulse extension into extension/dist/");
