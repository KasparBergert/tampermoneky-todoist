import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { strToU8, zipSync } from "fflate";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const name = "Todoist · Personal priority";
const base = "todoist-priority";
const scriptFile = `${base}.user.js`;
const archiveFile = `dist/${base}.zip`;
const readme = await readFile("README.md", "utf8");
const guide = readme.split("## How to use")[1]?.split("\n## ")[0].trim();
if (!guide || guide.includes("*/"))
  throw new Error("Missing or invalid README usage guide");
const comment = guide
  .replaceAll("`", "")
  .split("\n")
  .map((line) => (line ? ` * ${line}` : " *"))
  .join("\n");

const header = `// ==UserScript==
// @name         Todoist · Personal priority
// @namespace    local.todoist.personal-priority
// @version      1.1.4
// @description  Rank visible Todoist tasks by labels and time left, locally in this tab.
// @match        https://app.todoist.com/app/*
// @match        https://todoist.com/app/*
// @match        https://www.todoist.com/app/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

/*
 * LABEL FORMAT
 *
 *   %i5  — Importance       (0–10)
 *   %d4  — Difficulty       (0–10)
 *   %e7m — Mental energy    (0–10)
 *   %e2p — Physical energy  (0–10)
 *   %t3h — Estimated time   (h = hours, m = minutes)
 *   %s6  — Number of steps
 *
 * Ranges include %d5-7, %e4-6m, %e2-5p, %s4-8 and %t1-2h.
 * Leave unknown values out. Older labels like %m7 and %p2 still work.
 */`;

await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2022",
  banner: { js: header },
  outfile: `dist/${scriptFile}`,
  logLevel: "info",
  minify: true,
  sourcemap: true,
  treeShaking: true,
  keepNames: false,
});

const settings = { meta: { name }, settings: { enabled: true }, options: {} };
const files = {
  [scriptFile]: await readFile(`dist/${scriptFile}`),
  [`${base}.options.json`]: strToU8(JSON.stringify(settings)),
};

// Keep ZIP timestamps stable so identical builds produce identical archives.
const archive = zipSync(files, { mtime: new Date(2000, 0, 1) });
await writeFile(archiveFile, archive);
console.log(`Tampermonkey import ZIP written to ${archiveFile}`);
