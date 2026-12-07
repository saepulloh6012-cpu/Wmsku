import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { execSync } from "node:child_process";

/* id build: sha git (bila ada) + waktu build. Ditanam ke bundel (__BUILD_ID__) DAN diterbitkan sebagai version.json; keduanya selalu sama. */
let sha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "";
if (!sha) { try { sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { sha = "nogit"; } }
const BUILD_ID = `${sha}-${Date.now().toString(36)}`;
const versionJson = () => ({ name: "version-json", generateBundle() { (this as any).emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ id: BUILD_ID }) }); } });

export default defineConfig(({ command }) => ({ base: "./", plugins: [react(), tailwindcss(), versionJson()], define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __DEMO_ON__: JSON.stringify(command === "serve" || process.env.VITE_ENABLE_DEMO === "1") } }));
