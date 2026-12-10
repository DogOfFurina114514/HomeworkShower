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

const base = {
  platform: "browser",
  format: "iife",
  bundle: true,
  logLimit: 5,
  minify: true,
  target: "es2022",
  legalComments: "inline",
};

await build({
  ...base,
  stdin: { contents: 'import "@m3e/web/loading-indicator";', resolveDir: dependencies },
  outfile: join(vendor, "m3e-loader.js"),
  banner: { js: "/* M3E: @m3e/web/loading-indicator (see LICENSE.m3e.txt). */" },
});

await build({
  ...base,
  stdin: {
    contents: `
      import { M3eSnackbar } from "@m3e/web/all";
      import "@m3e/icons/outlined";
      window.M3eSnackbar = M3eSnackbar;
    `,
    resolveDir: dependencies,
  },
  outfile: join(vendor, "m3e.js"),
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
        // Skipped or canceled CSS transitions must not leave the calendar waiting forever.
        for (const index of [0, 2]) {
          source = replaceStyle(source, `views[${index}].addEventListener("transitionend", () => {`,
            `hsAfterCalendarSlide(views[${index}], () => {`);
        }
        source = replaceStyle(source, '      }, {\n        once: true\n      });\n    }), "f");',
          '      });\n    }), "f");', 2);
        for (const [step, direction] of [[-1, "-"], [1, "+"]]) {
          const originalMonthStep = `      activeDate.setMonth(this._activeDate.getMonth() ${direction} 1);
      while (activeDate.getMonth() === this._activeDate.getMonth()) {
        activeDate.setDate(activeDate.getDate() ${direction} 1);
      }`;
          source = replaceStyle(source, originalMonthStep, `      hsStepCalendarMonth(activeDate, ${step});`);
        }
        source += `
          function hsStepCalendarMonth(date, offset) {
            const day = date.getDate();
            date.setDate(1);
            date.setMonth(date.getMonth() + offset);
            const end = new Date(date);
            end.setMonth(date.getMonth() + 1, 0);
            date.setDate(Math.min(day, end.getDate()));
          }

          function hsAfterCalendarSlide(view, apply) {
            // Wait until the caller has updated the classes before reading transitions.
            Promise.resolve().then(() => {
              const slides = (view.getAnimations?.() ?? []).filter(animation => "transitionProperty" in animation);
              if (!slides.length) { apply(); return; }
              let pending = true;
              const finish = () => { if (pending) { pending = false; apply(); } };
              const timeout = setTimeout(finish, 600);
              Promise.allSettled(slides.map(animation => animation.finished)).then(() => {
                clearTimeout(timeout);
                finish();
              });
            });
          }
        `;
        return { contents: source };
      });
    },
  }],
  banner: { js: "/* M3E: @m3e/web/all and @m3e/icons/outlined (see LICENSE.m3e.txt). */" },
});
await copyFile(join(dependencies, "node_modules/@m3e/web/LICENSE"), join(vendor, "LICENSE.m3e.txt"));
