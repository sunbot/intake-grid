/**
 * Writes the release manifest (dist-apk/version.json) and release page text (dist-apk/release-notes.md) for a CI build,
 * or explains why the version name is not acceptable (exit 1). See src/features/about/release.ts.
 *
 *   git log --first-parent --format='%s%x1f%b%x1e' <previous>..HEAD \
 *     | node --experimental-strip-types --no-warnings scripts/android-release.mjs <previous version.json or "">
 *
 * Environment: VERSION_CODE, RELEASE_TAG (where this APK is kept), TEST_FROM (branch name for test builds, else empty),
 * GITHUB_SHA, GITHUB_REPOSITORY. The version name comes from app.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { checkVersionName, releaseBody, releaseManifest, releaseNotes } from '../src/features/about/release.ts';

const versionName = JSON.parse(readFileSync('app.json', 'utf8')).expo.version;
const prevPath = process.argv[2];
let previous = null;
if (prevPath && existsSync(prevPath)) {
  try { previous = JSON.parse(readFileSync(prevPath, 'utf8')); } catch { previous = null; }
}

const check = checkVersionName(versionName, previous);
if (!check.ok) {
  console.error(`::error::${check.message}`);
  process.exit(1);
}

const manifest = releaseManifest({
  versionName,
  versionCode: Number(process.env.VERSION_CODE),
  commit: process.env.GITHUB_SHA,
  tag: process.env.RELEASE_TAG,
  repository: process.env.GITHUB_REPOSITORY,
  publishedAt: new Date().toISOString(),
  notes: releaseNotes(readFileSync(0, 'utf8')),
});
mkdirSync('dist-apk', { recursive: true });
writeFileSync('dist-apk/version.json', `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync('dist-apk/release-notes.md', `${releaseBody(manifest, process.env.TEST_FROM || null)}\n`);
console.error(`Version ${versionName} (build ${manifest.versionCode}) → ${manifest.tag}; ${manifest.notes.length} change line(s)`);
console.log(versionName);
