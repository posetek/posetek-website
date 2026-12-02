import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import svelte from "@astrojs/svelte";
import tailwindcss from "@tailwindcss/vite";

// Astro owns the document entries; authenticated screens remain one client-only
// React application. Static hosting needs no server adapter or new auth layer.
export default defineConfig({
  site: "https://posetek.net",
  srcDir: "./astro",
  // Public legacy files come only from the verified release baseline.
  publicDir: "./astro/public",
  outDir: "./astro-dist",
  output: "static",
  build: { format: "preserve", assets: "_astro", inlineStylesheets: "never" },
  integrations: [react(), svelte(), {
    name: "posetek-application-dev-routes",
    hooks: {
      "astro:config:setup": ({ command, injectRoute }) => {
        // Netlify serves /signin from the isolated entry, which hands off to
        // the application document only after authentication.
        if (command === "dev") {
          injectRoute({ pattern: "/signin", entrypoint: new URL("./player-signin-astro/pages/player-signin.astro", import.meta.url) });
        }
      },
      "astro:server:setup": ({ server }) => {
        server.middlewares.use((request, _response, next) => {
          const url = new URL(request.url || "/", "http://localhost");
          // Mirror Netlify's application fallback during Astro development,
          // without intercepting source modules, generated assets, or marketing.
          if (/^\/(?:kickai\.html|feed(?:\.html)?|organization(?:\/leader(?:\/invite)?)?|join|roster|coachesview\.html|dashboard|programs|insights|admin(?:\/.*)?|athlete|profile\.html|drills\/.*|broadJumpPage\.html|changeOfDirectionPage\.html|dribblingPage\.html|privacy(?:\.html)?|support)\/?$/.test(url.pathname)) {
            request.url = "/application" + url.search;
          }
          next();
        });
      },
    },
  }],
  vite: {
    // Both technique values are public browser configuration, never credentials.
    envPrefix: ["PUBLIC_", "VITE_TECHNIQUE_GATEWAY_URL", "VITE_TECHNIQUE_APPCHECK_SITE_KEY"],
    plugins: [tailwindcss()], build: { chunkSizeWarningLimit: 1500 },
  },
  devToolbar: { enabled: false },
});
