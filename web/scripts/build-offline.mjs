/* Build tanpa Vite: esbuild + compiler Tailwind → satu file dist-offline/index.html.
   Dipakai bila npm install tidak tersedia; hasilnya juga bisa dipublikasikan sebagai satu halaman. */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDep, depRoot } from "./deps.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const esbuild = require(resolveDep("esbuild")), tw = require(resolveDep("tailwindcss"));

const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const candidates = new Set(files(join(root, "src")).filter((f) => /\.tsx?$/.test(f)).flatMap((f) => readFileSync(f, "utf8").split(/[\s"'`{}<>;=]+/)));
const twDir = join(depRoot("tailwindcss"), "tailwindcss");
const compiled = await tw.compile(readFileSync(join(root, "src/index.css"), "utf8"), {
  base: root,
  loadStylesheet: async (id) => { const p = join(twDir, id === "tailwindcss" ? "index.css" : id.replace(/^tailwindcss\//, "")); if (!existsSync(p)) throw new Error("CSS tidak ditemukan: " + id); return { path: p, base: dirname(p), content: readFileSync(p, "utf8") }; },
});
const css = compiled.build([...candidates]);

const js = await esbuild.build({
  entryPoints: [join(root, "src/main.tsx")], bundle: true, write: false, minify: true, format: "iife", target: "es2020",
  jsx: "automatic", loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"', __BUILD_ID__: '"offline"' }, nodePaths: [depRoot("react")], legalComments: "none",
});
/* font Inter ditanam sebagai data URI agar satu file tetap mandiri (Vite membuat berkas ber-hash untuk build biasa) */
const fontB64 = readFileSync(join(root, "src/assets/inter-latin.woff2")).toString("base64");
const minCss = (await esbuild.transform(css.replace(/url\(["']?\.\/assets\/inter-latin\.woff2["']?\)/g, () => `url(data:font/woff2;base64,${fontB64})`), { loader: "css", minify: true })).code;
const html = readFileSync(join(root, "index.html"), "utf8")
  .replace(/\s*<link rel="preload"[^>]*inter-latin\.woff2[^>]*>/, "")
  .replace("</head>", () => `  <style>${minCss.replace(/<\/style/gi, "<\\/style")}</style>\n  </head>`)
  .replace(/<script type="module" src="\/src\/main\.tsx"><\/script>/, () => `<script>${js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}</script>`);
mkdirSync(join(root, "dist-offline"), { recursive: true });
writeFileSync(join(root, "dist-offline/index.html"), html);
console.log(`dist-offline/index.html ${(html.length / 1024).toFixed(0)} KB (CSS ${(minCss.length / 1024).toFixed(0)} KB)`);
