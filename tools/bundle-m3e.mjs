// Run after installing esbuild, @m3e/web@2.14.1 and @m3e/icons@2.14.1 in the given directory.
import { copyFile, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dependencies = resolve(process.argv[2] || ".");
const vendor = fileURLToPath(new URL("../docs/vendor/", import.meta.url));
const require = createRequire(join(dependencies, "package.json"));
const { build } = require("esbuild");

function replaceStyle(source, before, after, occurrences = 1) {
  if (source.split(before).length !== occurrences + 1) {
    throw new Error(`Review the M3E style patch before upgrading: ${before}`);
  }
  return source.replaceAll(before, after);
}

await build({
  stdin: {
    contents: `
      import { M3eSnackbar } from "@m3e/web/all";
      import "@m3e/icons/outlined";
      window.M3eSnackbar = M3eSnackbar;
    `,
    resolveDir: dependencies,
  },
  outfile: join(vendor, "m3e.js"),
  platform: "browser",
  format: "iife",
  bundle: true,
  // The all-in-one bundle owns the registry used by its m3e-icon element.
  alias: { "@m3e/web/icon": require.resolve("@m3e/web/all") },
  plugins: [{
    name: "site-component-styles",
    setup(build) {
      build.onLoad({ filter: /[\\/]@m3e[\\/]web[\\/]dist[\\/]all\.js$/ }, async (args) => {
        let source = await readFile(args.path, "utf8");
        // Move the solid surface and its contents together instead of growing the surface behind them.
        source = replaceStyle(source, ".container::before { height: 35%;", ".container::before { height: 100%;", 2);
        // Size the calendar grid and its tap areas together on small screens.
        const cellWidth = "var(--hs-calendar-cell-width, 48px)";
        const rowHeight = "var(--hs-calendar-row-height, 48px)";
        source = replaceStyle(source, "width: calc(48px * 7);", `width: calc(${cellWidth} * 7);`);
        source = replaceStyle(source, ".body { position: relative; height: calc(48px * 7);",
          `.body { position: relative; height: calc(${rowHeight} * 7);`);
        for (const cell of ["td", "th"]) {
          source = replaceStyle(source, `${cell} { box-sizing: border-box; height: 48px; padding: 4px;`,
            `${cell} { box-sizing: border-box; height: ${rowHeight}; padding: 4px;`);
        }
        source = replaceStyle(source,
          ".touch { position: absolute; height: 48px; width: 48px; margin: auto; } td",
          `.touch { position: absolute; height: ${rowHeight}; width: ${cellWidth}; margin: auto; } td`);
        return { contents: source };
      });
    },
  }],
  logLimit: 5,
  minify: true,
  target: "es2022",
  legalComments: "inline",
  banner: { js: "/* M3E: @m3e/web/all and @m3e/icons/outlined (see LICENSE.m3e.txt). */" },
});
await copyFile(join(dependencies, "node_modules/@m3e/web/LICENSE"), join(vendor, "LICENSE.m3e.txt"));
