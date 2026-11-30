/** Runs one guard: `tsx scripts/test/guard.ts <name>`. Prints violations and exits 1 if there are any. */
import { pathToFileURL } from 'node:url';
import { type Check } from './guards/common.ts';
import { bundleSize, noNetworkDist, updateSizeBaseline } from './guards/dist.ts';
import { dataValid } from './guards/data.ts';
import { docsLinks } from './guards/docs.ts';
import { noNetworkSrc, preflight, privacyPaths, secrets } from './guards/rules.ts';
import { ROOT } from './root.ts';

export const GUARDS: Record<string, Check> = {
  preflight,
  'docs-links': docsLinks,
  'privacy-paths': privacyPaths,
  secrets,
  'data-valid': dataValid,
  'no-network-src': noNetworkSrc,
  'no-network-dist': noNetworkDist,
  'bundle-size': bundleSize,
};

async function main(): Promise<number> {
  const [name, flag] = process.argv.slice(2);
  if (name === 'bundle-size' && flag === '--update') {
    console.log(`bundle-size baseline set to ${updateSizeBaseline(ROOT)} bytes`);
    return 0;
  }
  const check = name === undefined ? undefined : GUARDS[name];
  if (!check) {
    console.error(`usage: tsx scripts/test/guard.ts <${Object.keys(GUARDS).join('|')}>`);
    return 2;
  }
  const problems = await check(ROOT);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(`guard ${name}: ${problems.length} problem(s)`);
    return 1;
  }
  console.log(`guard ${name}: ok`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main();
}
