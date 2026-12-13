import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");

const required = ["index.html", "styles.css", "app.js"];
const optional = ["sw.js", "manifest.webmanifest", "icons"];

for (const f of required) cpSync(f, `dist/${f}`);
for (const f of optional) {
  if (existsSync(f)) cpSync(f, `dist/${f}`, { recursive: true });
  else console.warn(`build: optional ${f} not present yet, skipping`);
}
console.log("Built dist/ (static site for adapter-nodejs --static-dir)");
