import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = path => fileURLToPath(new URL(path, import.meta.url));
const assets = ["public/brand/posetek-p.svg", "fieldkit/assets/MANROPE-OFL.txt", "fieldkit/assets/MONTAGU-SLAB-OFL.txt"];

export default defineConfig({
  root: here("./"),
  publicDir: false,
  envDir: false,
  resolve: {
    alias: [
      { find: /^(?:\.\.\/)*(?:\.\/)?(?:lib\/)?firebase$/, replacement: here("./services.ts") },
      { find: /^\.\.\/lib\/access-link-issuer$/, replacement: here("./links.ts") },
    ],
  },
  build: { outDir: here("../node_modules/.cache/leader-demo"), emptyOutDir: true },
  plugins: [react(), {
    name: "standalone-leader-demo",
    generateBundle() {
      for (const id of this.getModuleIds()) {
        if (/\/node_modules\/(?:@firebase|firebase)\/|\/src\/lib\/firebase\./.test(id)) {
          this.error("A live Firebase dependency entered the demo.");
        }
      }
      for (const asset of assets) {
        this.emitFile({ type: "asset", fileName: asset.replace("public/", ""), source: readFileSync(here("../" + asset)) });
      }
      this.emitFile({ type: "asset", fileName: "_headers", source: `/*
  Content-Security-Policy: default-src 'self'; connect-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
` });
    },
  }],
});
