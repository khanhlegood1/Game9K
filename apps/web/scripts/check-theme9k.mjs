import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const app = resolve(process.cwd(), "src/app");
const read = (path) => readFileSync(resolve(app, path), "utf8");
const tokens = read("design-tokens.css");
const material = read("hum-material.css");
const globals = read("globals.css");
const layout = read("layout.tsx");
const cssFiles = [];
function collectCss(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) collectCss(path);
    else if (entry.isFile() && entry.name.endsWith(".css")) cssFiles.push(path);
  }
}
collectCss(app);
const requiredTokens = [
  "--color-paper:", "--color-ink:", "--color-accent:", "--color-accent-2:",
  "--color-accent-3:", "--color-mint:", "--color-focus:", "--font-display:",
  "--font-body:", "--radius-card:", "--shadow-card:", "--grain:", "--fibre:"
];
const failures = [];
for (const token of requiredTokens) {
  if (!tokens.includes(token)) failures.push(`missing Hum token ${token}`);
}
if (!tokens.includes("html,body{overflow-x:clip}")) failures.push("missing horizontal overflow guard on html and body");
if (!tokens.includes(":focus-visible")) failures.push("missing visible keyboard focus rule");
if (!tokens.includes("prefers-reduced-motion:reduce")) failures.push("missing reduced-motion fallback");
if (!layout.includes('import "./design-tokens.css";')) failures.push("shared design tokens are not loaded by the root layout");
if (!layout.includes('import "./globals.css";')) failures.push("global stylesheet import is missing");
if (/transition\s*:\s*all\b/i.test(tokens + material)) failures.push("transition: all is forbidden");
if (/transition\s*:\s*all\b/i.test(globals)) failures.push("transition: all is forbidden in globals.css");
if (/#(?:[0-9a-f]{3,8})\b|\b(?:rgba?|hsla?)\s*\(/i.test(globals)) failures.push("globals.css contains hard-coded colour literals; use shared Hum tokens");
if (/\bInter\b|Segoe UI/i.test(globals)) failures.push("globals.css contains a legacy font stack; use --font-body");
if (/\.eyebrow\s*\{[^}]*letter-spacing\s*:\s*\.1[0-9]+em/i.test(globals)) failures.push("globals.css contains tracked eyebrow styling; remove decorative eyebrow treatment");
for (const path of cssFiles) {
  const source = readFileSync(path, "utf8");
  const relative = path.slice(app.length + 1);
  if (/radial-gradient\s*\(/i.test(source)) {
    failures.push(relative + ": radial glow/wash is not allowed by the Hum material gate");
  }
  if (/(?:filter|backdrop-filter)\s*:\s*blur\s*\(/i.test(source)) {
    failures.push(relative + ": blur effects are not allowed in the Hum material layer");
  }
  if (/#(?:[0-9a-f]{3,8})\b|\b(?:rgba?|hsla?)\s*\(/i.test(source)) {
    failures.push(relative + ": raw colour literals must use shared Hum tokens");
  }
  if (/(?:color|background(?:-color)?)\s*:\s*(?:white|black)\b/i.test(source)) {
    failures.push(relative + ": absolute white/black colours must use shared Hum tokens");
  }
  const hasTrackedSmallLabel = [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((match) => {
    const selector = match[1];
    const declarations = match[2];
    const isLabel = /label|caption|meta|nav|table|tag|chip|badge|pill|eyebrow/i.test(selector);
    const smallType = /font-size\s*:\s*(?:1[0-5]|[1-9])px/i.test(declarations);
    const tracked = /letter-spacing\s*:\s*(?:0\.(?:0[4-9]|[1-9]\d)|[1-9]\d?)em/i.test(declarations);
    const uppercase = /text-transform\s*:\s*uppercase/i.test(declarations);
    return (isLabel || smallType) && (tracked || uppercase);
  });
  if (hasTrackedSmallLabel) {
    failures.push(relative + ": small labels must use sentence case and <= 0.03em tracking (Theme9K gate 67)");
  }
  if (!source.includes("Game9K") || !source.includes("Critique:")) {
    failures.push(relative + ": missing Theme9K Game9K/Critique stamp");
  }
}
if (failures.length) {
  console.error("Theme9K design guardrails: FAIL");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`Theme9K design guardrails: PASS (${cssFiles.length} stamped CSS files; shared Hum tokens, keyboard focus, reduced motion, overflow, and motion safety)`);
