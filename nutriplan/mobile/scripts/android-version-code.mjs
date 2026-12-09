/**
 * Prints the Android versionCode for this CI build, or explains why there is none (exit 1).
 * Release titles come on stdin, one per line (gh release list). See src/features/about/versionCode.ts.
 *   gh release list --json name --jq '.[].name' | node --experimental-strip-types --no-warnings scripts/android-version-code.mjs
 */
import { readFileSync } from 'node:fs';
import { chooseVersionCode } from '../src/features/about/versionCode.ts';

const titles = readFileSync(0, 'utf8').split('\n').filter(Boolean);
const r = chooseVersionCode(process.env.GITHUB_RUN_NUMBER, process.env.ANDROID_VERSION_CODE_OFFSET, titles);
if (r.ok) {
  console.error(`versionCode ${r.versionCode} (highest published build: ${r.highest ?? 'none'})`);
  console.log(r.versionCode);
} else {
  console.error(`::error::${r.message}`);
  process.exitCode = 1;
}
