// Regenerates client/src/images.ts from the originals in
// client/src/assets/. Run after changing any game image:
//   node client/embed-images.mjs
// Needs GraphicsMagick (`gm`) for the WebP re-encode
// (max 720px, quality 72); the embedded data URIs are what the
// game actually loads, so the art travels with the JS bundle
// to the public link and to text-only copies of the source.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ASSETS = new URL("./src/assets/", import.meta.url).pathname;
const OUT = new URL("./src/images.ts", import.meta.url).pathname;

// Map key (as initOnline expects) -> original file in assets/.
const MAP = [
  ["engineer", "role-engineer.webp"],
  ["civil", "role-civil.webp"],
  ["rich", "role-rich.webp"],
  ["guru", "role-guru.webp"],
  ["chicken", "role-chicken.webp"],
  ["influencer-busty", "role-influencer-busty.webp"],
  ["influencer-dance", "role-influencer-dance.webp"],
  ["expo-poster", "expo-poster.jpg"],
  ["travel-expo", "travel-expo.webp"],
  ...[
    "busty-subs", "busty-sponsor", "busty-viral", "busty-onlyfans",
    "busty-sugar", "busty-marry", "dance-gig", "dance-sugar",
    "rich-dad", "rich-crypto", "rich-carshop", "guru-subs",
    "guru-lecture", "guru-daytrade", "chicken-branch",
    "chicken-recipe", "chicken-contest", "dance-tender",
    "dance-viral", "dance-marry", "date-engineer", "date-civil",
    "date-rich", "date-guru", "date-chicken",
  ].map((e) => [`event-${e}`, `event-${e}.webp`]),
];

const tmp = mkdtempSync(join(tmpdir(), "embed-images-"));
const lines = [
  "/* Game images embedded as data URIs.",
  "   The published copy and the GitHub text copy do not carry the",
  "   binary files in client/src/assets/, so importing them as",
  "   separate static files left every portrait grey there. Embedding",
  "   keeps the art inside the JS bundle wherever the code goes.",
  "   Originals stay in client/src/assets/; after changing one,",
  "   regenerate this file with: node client/embed-images.mjs",
  "   (re-encodes WebP max 720px, quality 72, then base64). */",
  "export const IMAGES: Record<string, string> = {",
];
for (const [key, file] of MAP) {
  const out = join(tmp, `${key}.webp`);
  // The expo poster is shown wide; keep its 1280px width.
  const cap = key === "expo-poster" ? "1280x1280>" : "720x720>";
  execFileSync("gm", [
    "convert", join(ASSETS, file),
    "-resize", cap, "-quality", "72", out,
  ]);
  const b64 = readFileSync(out).toString("base64");
  lines.push(`  "${key}": "data:image/webp;base64,${b64}",`);
}
lines.push("};");
writeFileSync(OUT, lines.join("\n") + "\n");
console.log(`wrote ${OUT} (${MAP.length} images)`);
