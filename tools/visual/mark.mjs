#!/usr/bin/env node
/**
 * A brand mark, from npm instead of a CDN.
 *
 * `cdn.jsdelivr.net`, `unpkg.com` and `upload.wikimedia.org` all answer HTTP 000 from this
 * sandbox, so "fetch the logo from the internet" only works against hosts on the egress
 * allowlist. `simple-icons` is the npm-published copy of the same icon set (CC0; the marks
 * themselves stay their owners' trademarks), which makes it the reliable source here.
 *
 *   node tools/visual/mark.mjs phonepe            # inspect: title, colour, path length
 *   node tools/visual/mark.mjs phonepe --svg /tmp/phonepe.svg
 *
 * Egress-allowlisted alternatives when a mark is not in the set: raw.githubusercontent.com
 * for a repo that tracks the file, or `github.com/<owner>/<repo>` + npm for its package.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const argv = process.argv.slice(2);
const slug = argv[0];
const svgIndex = argv.indexOf('--svg');
const svgOut = svgIndex === -1 ? null : argv[svgIndex + 1];

if (!slug) {
  const all = require('simple-icons');
  const names = Object.keys(all)
    .filter((k) => k.startsWith('si'))
    .map((k) => all[k].slug)
    .sort();
  console.log(`${names.length} marks. e.g. ${names.filter((n) => /pay|upi|visa|bank/.test(n)).join(', ')}`);
  process.exit(0);
}

const all = require('simple-icons');
const key = Object.keys(all).find((k) => all[k].slug === slug);
if (!key) {
  console.error(`no "${slug}" in simple-icons; try: node tools/visual/mark.mjs`);
  process.exit(1);
}

const icon = all[key];
console.log(`title  ${icon.title}`);
console.log(`hex    #${icon.hex}`);
console.log(`path   ${icon.path.length} chars`);

if (svgOut) {
  const svg = `<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>${icon.title}</title><path d="${icon.path}"/></svg>`;
  writeFileSync(svgOut, svg);
  console.log(`wrote  ${svgOut}`);
}
