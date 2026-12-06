// Builds every script into dist/:
//   <name>.js            one readable file, the one to host and load from a URL.
//                        Not minified, so anyone can read what runs in their game.
//   <name>.quickbar.txt  the whole script as one quick bar link
//                        (javascript:...), to paste instead of a URL; minified
//                        to keep the link short.
// Usage: node tools/build.ts
import { build } from 'esbuild';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { VERSION as FARM_VERSION } from '../src/phis-mass-farm/version.ts';
import { VERSION as SCAVENGE_VERSION } from '../src/phis-mass-scavenge/version.ts';
import { VERSION as TRIBE_VERSION } from '../src/phis-tribe-troops/version.ts';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { author: string; homepage?: string; license: string };

const SCRIPTS = [
  { name: 'phis-mass-farm', version: FARM_VERSION, about: 'Farm assistant: farms for all villages, one click per farm.' },
  { name: 'phis-mass-scavenge', version: SCAVENGE_VERSION, about: 'Mass scavenging for all villages, one click per group.' },
  { name: 'phis-tribe-troops', version: TRIBE_VERSION, about: 'Troops of all tribe members, village by village, as CSV.' },
];

// No code created from strings in a built script.
const EVAL = /(^|[^.A-Za-z0-9_$])(eval|Function)\(|new Function/;

const options = (name: string) => ({
  entryPoints: [`src/${name}/main.ts`],
  bundle: true,
  format: 'iife' as const,
  target: 'es2020',
  charset: 'utf8' as const,
  legalComments: 'none' as const,
  logLevel: 'warning' as const,
});

/**
 * The script as a `javascript:` link. The browser percent-decodes such a link
 * before it runs it, so `%` and everything that is not printable ASCII is
 * percent-encoded; so are `#`, `"`, `<` and `>`, which a page could otherwise
 * read as the end of the link.
 */
function quickbarLink(code: string): string {
  const keep = (c: string) => c >= ' ' && c <= '~' && !'%#"<>'.includes(c);
  return `javascript:${[...code].map((c) => (keep(c) ? c : encodeURIComponent(c))).join('')}`;
}

for (const s of SCRIPTS) {
  const file = `dist/${s.name}.js`;
  // The first line is the name and version, so a hosted file shows which version it is.
  const banner = [
    `// ${s.name} ${s.version}`,
    `// ${s.about}`,
    `// By ${pkg.author}. License: ${pkg.license}.${pkg.homepage ? ` Source: ${pkg.homepage}` : ''}`,
  ].join('\n');
  await build({ ...options(s.name), outfile: file, banner: { js: banner } });

  const min = await build({ ...options(s.name), write: false, minify: true });
  // A block comment: a line comment would hide the rest of the one-line link.
  const code = `/*${s.name} ${s.version} by ${pkg.author}*/${min.outputFiles[0]!.text.trim()}`;
  const link = `dist/${s.name}.quickbar.txt`;
  writeFileSync(link, `${quickbarLink(code)}\n`);

  for (const f of [file, link]) if (EVAL.test(readFileSync(f, 'utf8'))) throw new Error(`${f} contains eval/Function`);
  console.log(`${file}  ${s.version}  ${(statSync(file).size / 1024).toFixed(1)} KB, quick bar link ${statSync(link).size - 1} characters`);
}
