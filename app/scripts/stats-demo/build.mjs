import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "vite";

const root = resolve(import.meta.dirname, "../..");
const evidence = resolve(root, "../docs/engineering/evidence/stats-demo");
const output = resolve(root, "../artifacts/stats-demo");
const mobileDir = process.argv[2];

// Bundle just the tour and the same replay component used by the report.
// Keep the project's server, environment files and public directory out of this build.
const [bundle] = await build({
  root,
  configFile: false,
  envDir: false,
  publicDir: false,
  logLevel: "warn",
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    lib: { entry: join(import.meta.dirname, "main.jsx"), name: "StatsDemo", formats: ["iife"] },
    write: false,
    minify: true,
  },
});
const script = bundle.output.find((item) => item.type === "chunk").code.replace(/<\/script/gi, "<\\/script");
const css = await readFile(join(import.meta.dirname, "style.css"), "utf8");
const licenses = await Promise.all(
  ["react", "react-dom", "scheduler"].map(
    async (name) => name + "\n" + (await readFile(join(root, "node_modules", name, "LICENSE"), "utf8")),
  ),
);

async function screens(dir, names) {
  const entries = await Promise.all(
    names.map(async (name) => {
      const image = await readFile(join(dir, name + ".webp"), "base64");
      return [name, "data:image/webp;base64," + image];
    }),
  );
  return Object.fromEntries(entries);
}

async function writeDemo(file, captures, mobile = null) {
  const data = JSON.stringify({ captures, mobile }).replaceAll("<", "\\u003c");
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>PoseTek · Stats and drill report</title>
  <style>${css}</style>
</head>
<body>
  <div id="root"></div>
  <script>Object.assign(window, ${data})</script>
  <script>${script}</script>
  <!--${licenses.join("\n")}-->
</body>
</html>`;
  const path = join(output, file);
  await writeFile(path, html);
  console.log("Created", path);
}

await mkdir(output, { recursive: true });
const web = await screens(evidence, ["dribble", "sprint", "attempts", "sprints"]);
await writeDemo("PoseTek-Web.html", web);
if (mobileDir) {
  const mobile = JSON.parse(await readFile(join(mobileDir, "ios.json"), "utf8"));
  const ios = await screens(mobileDir, ["first", "mix", "history", "hiit", "tested"]);
  await writeDemo("PoseTek-Stats.html", { ...web, ...ios }, mobile);
}
