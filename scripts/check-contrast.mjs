import { readFile } from "node:fs/promises";

const css = await readFile(
  new URL("../src/index.css", import.meta.url),
  "utf8",
);
function extractBlock(source, selector) {
  const startMatch = source.match(selector);
  if (!startMatch || startMatch.index === undefined) return undefined;
  const opening = source.indexOf("{", startMatch.index);
  let depth = 0;
  for (let index = opening; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(opening + 1, index);
    }
  }
  return undefined;
}

const lightBlock = extractBlock(css, /:root\s*\{/);
const explicitDarkBlock = extractBlock(css, /:root\[data-theme="dark"\]\s*\{/);
const mediaIndex = css.indexOf("@media (prefers-color-scheme: dark)");
const mediaStart = mediaIndex >= 0 ? css.slice(mediaIndex) : "";
const darkBlock = extractBlock(
  mediaStart,
  /:root:not\(\[data-theme="light"\]\):not\(\[data-theme="dark"\]\)\s*\{/,
);

if (!lightBlock || !darkBlock || !explicitDarkBlock) {
  throw new Error("Could not find both light and dark theme token blocks.");
}

function tokensFrom(block) {
  return new Map(
    [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [
      name,
      value
        .trim()
        .replace(/\s+/g, " ")
        .replace(/\(\s/g, "(")
        .replace(/\s+\)/g, ")"),
    ]),
  );
}

const explicitDarkTokens = tokensFrom(explicitDarkBlock);
const systemDarkTokens = tokensFrom(darkBlock);
for (const [name, value] of explicitDarkTokens) {
  if (systemDarkTokens.get(name) !== value) {
    throw new Error(
      `Dark theme token parity failed: ${name} differs between explicit Dark and System.`,
    );
  }
}

function channels(hex) {
  const value = hex.slice(1);
  const expanded =
    value.length === 3
      ? [...value].map((digit) => digit + digit).join("")
      : value.slice(0, 6);
  return [0, 2, 4].map((offset) => {
    const channel = parseInt(expanded.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
}

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const [red, green, blue] = channels(hex);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const values = [luminance(foreground), luminance(background)].sort(
    (first, second) => second - first,
  );
  return (values[0] + 0.05) / (values[1] + 0.05);
}

const requiredPairs = [
  ["--color-text", "--color-canvas"],
  ["--color-text", "--color-surface"],
  ["--color-muted", "--color-canvas"],
  ["--color-muted", "--color-surface"],
  ["--color-nav-label", "--color-surface"],
  ["--color-accent-strong", "--color-canvas"],
  ["--color-on-accent", "--color-accent-strong"],
  ["--color-success", "--color-success-tint"],
  ["--color-warning", "--color-warning-tint"],
  ["--color-danger", "--color-danger-tint"],
  ["--color-info", "--color-info-tint"],
];

function resolve(name, theme, base, overrides) {
  let value = overrides.get(name) ?? base.get(name);
  if (!value) {
    throw new Error(`Missing color token ${name} in the ${theme} theme.`);
  }
  const alias = value.match(/^var\((--[\w-]+)\)$/);
  if (alias) value = resolve(alias[1], theme, base, overrides);
  if (!/^#[\da-fA-F]{3,8}$/.test(value)) {
    throw new Error(`Unsupported color token ${name} in the ${theme} theme.`);
  }
  return value;
}

let failed = false;
for (const [theme, block] of [
  ["light", lightBlock],
  ["dark", darkBlock],
]) {
  const base = tokensFrom(lightBlock);
  const overrides = tokensFrom(block);
  for (const [foregroundName, backgroundName] of requiredPairs) {
    const foreground = resolve(foregroundName, theme, base, overrides);
    const background = resolve(backgroundName, theme, base, overrides);
    const ratio = contrastRatio(foreground, background);
    const status = ratio >= 4.5 ? "PASS" : "FAIL";
    console.log(
      `${status} ${theme} ${foregroundName} on ${backgroundName}: ${ratio.toFixed(2)}:1`,
    );
    if (ratio < 4.5) failed = true;
  }
}

if (failed) {
  throw new Error("A text/background color pair is below WCAG AA (4.5:1).");
}
