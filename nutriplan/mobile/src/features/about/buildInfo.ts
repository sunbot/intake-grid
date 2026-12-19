/**
 * What build of Intake Grid is running, in words a person can compare with the APK's release page.
 *
 * The values come from two places, both fixed when the app is built (never looked up at runtime):
 * - the app config (`app.json`): the semantic app version, and on Android the versionCode CI wrote into it;
 * - `EXPO_PUBLIC_*` variables CI sets before bundling: the source commit, the build number it chose, and the run id.
 * A local or development build has none of the CI values, and says so instead of inventing them.
 */

export type BuildEnv = {
  /** Full source commit SHA (`GITHUB_SHA`). */
  gitSha?: string;
  /** The Android versionCode CI chose, as baked into the JS bundle. */
  buildNumber?: string;
  /** CI run id and attempt, e.g. "48204934324.1". */
  buildId?: string;
  /** Branch the build came from. */
  buildRef?: string;
};

export type BuildInput = {
  platform: string;
  appVersion?: string | null;
  /** versionCode from the embedded app config (Android only). */
  androidVersionCode?: number | null;
  env: BuildEnv;
};

export type BuildInfo = {
  appVersion: string;
  /** Android build number (versionCode); null on web/iOS or when the build doesn't record one. */
  androidBuild: number | null;
  commit: string | null;
  commitShort: string | null;
  buildId: string | null;
  buildRef: string | null;
  /** True when no source commit was recorded (normally a local or development build). */
  isDevelopment: boolean;
  /** Set when the bundle's build number and the app config's versionCode disagree (a broken build). */
  mismatch: string | null;
  /** One line for the screen, e.g. "Version 1.1.0 (build 64) · 818b134" (the same form as the release page). */
  summary: string;
  /** Plain text to copy into a bug report. */
  details: string;
};

const SHA = /^[0-9a-f]{7,40}$/i;
const clean = (s?: string | null) => (s ?? '').trim();

function positiveInt(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
}

export function buildInfo(i: BuildInput): BuildInfo {
  const appVersion = clean(i.appVersion) || 'unknown';
  const sha = clean(i.env.gitSha);
  const commit = SHA.test(sha) ? sha.toLowerCase() : null;
  const commitShort = commit ? commit.slice(0, 7) : null;
  const buildId = clean(i.env.buildId) || null;
  const buildRef = clean(i.env.buildRef) || null;
  const isAndroid = i.platform === 'android';

  // On Android the installed app's own versionCode is the truth; the bundle's copy is only used to cross-check it.
  const configCode = isAndroid ? positiveInt(i.androidVersionCode) : null;
  const bundleCode = isAndroid ? positiveInt(i.env.buildNumber) : null;
  const androidBuild = configCode ?? bundleCode;
  const mismatch =
    configCode !== null && bundleCode !== null && configCode !== bundleCode
      ? `Build number mismatch: the app says ${configCode}, its code says ${bundleCode}`
      : null;

  const parts = [androidBuild !== null ? `Version ${appVersion} (build ${androidBuild})` : `Version ${appVersion}`];
  parts.push(commitShort ?? 'commit not recorded');
  const summary = parts.join(' · ');

  const lines = [
    `Intake Grid ${appVersion}`,
    `Platform: ${i.platform}`,
    ...(isAndroid ? [`Android build: ${androidBuild ?? 'not recorded'}`] : []),
    `Commit: ${commit ?? 'not recorded (usually a local or development build)'}`,
    ...(buildId ? [`CI run: ${buildId}${buildRef ? ` (${buildRef})` : ''}`] : []),
    ...(mismatch ? [mismatch] : []),
  ];

  return { appVersion, androidBuild, commit, commitShort, buildId, buildRef, isDevelopment: !commit, mismatch, summary, details: lines.join('\n') };
}
