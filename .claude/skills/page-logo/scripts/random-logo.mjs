#!/usr/bin/env node
// Writes a random logo mark (SVG) for a page when page-logo's lockLogo is false.
// Usage: node .claude/skills/page-logo/scripts/random-logo.mjs <output.svg> [more outputs...]
// Every output gets the same logo (e.g. the tab icon and the header copy).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const outs = process.argv.slice(2);
if (outs.length === 0) {
  console.error("Usage: random-logo.mjs <output.svg> [more outputs...]");
  process.exit(1);
}

const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
// HSL -> #rrggbb (hex works everywhere, including SVG favicons).
const hsl = (h, s, l) => {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
};

// Two colours far apart on the colour wheel, steering clear of the
// EveryMoment indigo (~243deg) + orange (~7deg) pair.
let h1;
do h1 = rand(0, 359); while (Math.abs(h1 - 243) < 25 || h1 < 20 || h1 > 345);
const h2 = (h1 + rand(90, 180)) % 360;
const c1 = hsl(h1, rand(60, 85), rand(45, 58));
const c2 = hsl(h2, rand(65, 90), rand(52, 62));

const shapes = [
  // ring + dot
  () => `<circle cx="60" cy="60" r="40" fill="none" stroke="url(#g)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${rand(170, 215)} 60" transform="rotate(${rand(0, 359)} 60 60)"/><circle cx="${rand(30, 90)}" cy="${rand(30, 90)}" r="10" fill="${c2}"/>`,
  // rounded square + inner circle
  () => `<rect x="14" y="14" width="92" height="92" rx="${rand(18, 32)}" fill="url(#g)"/><circle cx="60" cy="60" r="${rand(16, 26)}" fill="#fff" fill-opacity="0.9"/>`,
  // four petals
  () => [0, 90, 180, 270].map((a) => `<ellipse cx="60" cy="34" rx="16" ry="26" fill="url(#g)" transform="rotate(${a + rand(-8, 8)} 60 60)"/>`).join("") + `<circle cx="60" cy="60" r="9" fill="#fff"/>`,
  // diamond + spark
  () => `<rect x="27" y="27" width="66" height="66" rx="14" fill="url(#g)" transform="rotate(45 60 60)"/><circle cx="60" cy="60" r="${rand(8, 14)}" fill="#fff"/>`,
  // two overlapping circles
  () => `<circle cx="46" cy="60" r="30" fill="${c1}" fill-opacity="0.9"/><circle cx="74" cy="60" r="30" fill="${c2}" fill-opacity="0.85"/>`,
];

const svg = `<svg width="120" height="120" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
  <title>Page logo</title>
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  ${shapes[rand(0, shapes.length - 1)]()}
</svg>
`;

for (const out of outs) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, svg);
}
console.log(`Random logo written to ${outs.join(", ")} (colours ${c1} and ${c2})`);
