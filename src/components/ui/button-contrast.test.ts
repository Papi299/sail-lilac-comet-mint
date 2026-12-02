import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001B — the destructive
 * confirmation button ("Clear history", and "Cancel download", which shares
 * it) keeps WCAG 2.x contrast of at least 4.5:1 for its 14 px label in both
 * themes, at rest and on hover. Computed from the real sources: the theme
 * tokens in styles.css, the variant's classes in button.tsx, and the dialog
 * surface in alert-dialog.tsx. A real browser measures the rendered colours too
 * (the review kit).
 */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../../styles.css");
const buttonSource = read("./button.tsx");
const dialogSource = read("./alert-dialog.tsx");

type Theme = "light" | "dark";

function tokens(theme: Theme): Map<string, string> {
  const selector = theme === "light" ? ":root" : ".dark";
  const block = new RegExp(`^${selector.replace(".", "\\.")} \\{([^}]*)\\}`, "m").exec(css);
  assert.ok(block, `the ${selector} token block`);
  return new Map([...block[1].matchAll(/--([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function hex(value: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(value);
  assert.ok(m, `a plain hex colour: ${value}`);
  return [0, 2, 4].map((i) => Number.parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const linear = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The element at `opacity` over `surface`, as browsers composite it (gamma-encoded sRGB). */
function over(colour: [number, number, number], surface: [number, number, number], opacity: number) {
  return colour.map((c, i) => Math.round(c * opacity + surface[i] * (1 - opacity))) as [number, number, number];
}

/** The colours a class list paints in `theme`: `dark:` classes win in the dark theme. */
function paint(classes: string[], theme: Theme) {
  const t = tokens(theme);
  const pick = (prefix: string) => {
    const dark = classes.find((c) => c.startsWith(`dark:${prefix}`));
    const plain = classes.find((c) => c.startsWith(prefix));
    const chosen = theme === "dark" && dark ? dark.slice("dark:".length) : plain;
    assert.ok(chosen, `a ${prefix} class`);
    const name = chosen.slice(prefix.length);
    if (name === "white") return hex("#ffffff");
    if (name === "black") return hex("#000000");
    const value = t.get(name);
    assert.ok(value, `token --${name}`);
    return hex(value);
  };
  const hoverOpacity = classes.find((c) => /^hover:opacity-\d+$/.test(c));
  return {
    text: pick("text-"),
    fill: pick("bg-"),
    hoverOpacity: hoverOpacity ? Number(hoverOpacity.split("-")[1]) / 100 : 1,
    surface: hex(t.get("popover") ?? ""),
  };
}

function ratios(classes: string[], theme: Theme) {
  const { text, fill, hoverOpacity, surface } = paint(classes, theme);
  return {
    rest: contrast(text, fill),
    hover: contrast(over(text, surface, hoverOpacity), over(fill, surface, hoverOpacity)),
  };
}

const destructive = (/destructive:\s*"([^"]+)"/.exec(buttonSource)?.[1] ?? "").split(/\s+/).filter(Boolean);

describe("the destructive confirmation button's contrast", () => {
  it("is the one AlertDialogAction uses, on the dialog's popover surface", () => {
    assert.match(dialogSource, /AlertDialogPrimitive\.Action[\s\S]*buttonVariants\(\{ variant: "destructive" \}\)/);
    assert.match(dialogSource, /bg-popover/);
    assert.ok(destructive.length > 0, "the variant's classes were found");
  });

  for (const theme of ["light", "dark"] as const) {
    it(`reaches at least 4.5:1 in the ${theme} theme, at rest and on hover`, () => {
      const { rest, hover } = ratios(destructive, theme);
      assert.ok(rest >= 4.5, `${theme} rest ${rest.toFixed(2)}:1`);
      assert.ok(hover >= 4.5, `${theme} hover ${hover.toFixed(2)}:1`);
    });
  }

  it("the check can fail: the previous white label measured 2.79:1 on the dark theme's red", () => {
    const previous = ["bg-destructive", "text-white", "hover:opacity-90"];
    assert.equal(ratios(previous, "dark").rest.toFixed(2), "2.79");
    assert.ok(ratios(previous, "light").rest >= 4.5, "light was fine before as well");
  });
});
