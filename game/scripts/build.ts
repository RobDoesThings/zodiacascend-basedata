// npm run game:build
// Bundles the game into dist/play/ (served at /play/ on the Pages site, next to the card art).

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const ROOT = join(import.meta.dirname, "..", "..");
const OUT = join(ROOT, "dist", "play");
mkdirSync(OUT, { recursive: true });

await build({
  entryPoints: [join(ROOT, "game", "src", "ui", "main.ts")],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020", "safari14"],
  outfile: join(OUT, "game.js"),
  logLevel: "warning",
});
copyFileSync(join(ROOT, "game", "src", "ui", "game.css"), join(OUT, "game.css"));

// Version asset URLs so a new deploy never runs with a cached old script.
const stamp = Date.now().toString(36);
const html = readFileSync(join(ROOT, "game", "src", "ui", "index.html"), "utf8")
  .replace('href="game.css"', `href="game.css?v=${stamp}"`)
  .replace('src="game.js"', `src="game.js?v=${stamp}"`);
writeFileSync(join(OUT, "index.html"), html);
console.log("game: built dist/play/");
