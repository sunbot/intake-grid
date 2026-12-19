/**
 * Android release versioning (docs/DEPLOY.md, "Versions and releases").
 *
 * - The version name ("1.1.0") is chosen by a person, in `app.json`; the build number (versionCode) is chosen by CI.
 * - Every master build is kept as its own release, `android-v<version>-build<N>`, which is never moved or replaced.
 *   `android-latest` always holds a copy of the newest one.
 * - Each release carries `version.json` (an {@link AndroidRelease}); the server reads the newest one so the app can say
 *   whether it is up to date.
 *
 * Pure functions only: CI calls them through `scripts/android-release.mjs`, and they are unit-tested.
 */

export type AndroidRelease = {
  versionName: string;
  versionCode: number;
  /** Full source commit. */
  commit: string;
  /** Release tag holding this exact APK. */
  tag: string;
  /** Download link for this exact APK (not `android-latest`, which moves). */
  apkUrl: string;
  releaseUrl: string;
  /** ISO 8601 time the build was published. */
  publishedAt: string;
  /** What changed since the previous master build, one line each. */
  notes: string[];
};

const VERSION = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;

/** "1.1.0" → [1, 1, 0]; anything else (prefixes, suffixes, leading zeros) → null. */
export function parseVersionName(v: string): [number, number, number] | null {
  const m = VERSION.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Negative when a < b, 0 when equal, positive when a > b. Both must parse. */
export function compareVersionNames(a: string, b: string): number {
  const x = parseVersionName(a);
  const y = parseVersionName(b);
  if (!x || !y) throw new Error(`Not a version name: ${!x ? a : b}`);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

export const releaseTag = (versionName: string, versionCode: number) => `android-v${versionName}-build${versionCode}`;

/** The version name must be a plain x.y.z and never go backwards from the newest published build. */
export function checkVersionName(name: string, previous: Pick<AndroidRelease, 'versionName'> | null): { ok: true } | { ok: false; message: string } {
  if (!parseVersionName(name)) return { ok: false, message: `app.json "version" is "${name}"; it must look like 1.2.0 (three whole numbers).` };
  if (previous && parseVersionName(previous.versionName) && compareVersionNames(name, previous.versionName) < 0)
    return { ok: false, message: `app.json "version" ${name} is lower than the published ${previous.versionName}. Version names only go up.` };
  return { ok: true };
}

/**
 * One line per change from `git log --first-parent --format=%s%x1f%b%x1e <previous>..HEAD`, newest first:
 * a merged pull request is its title and number, a direct commit its subject. Merges of one branch into another
 * ("Merge branch 'master' into …") are housekeeping and left out. At most `max` lines; the rest are counted.
 */
export function releaseNotes(log: string, max = 20): string[] {
  const lines: string[] = [];
  for (const record of log.split('\x1e')) {
    const [subject = '', body = ''] = record.replace(/^\s+/, '').split('\x1f');
    const s = subject.trim();
    if (!s) continue;
    const pr = /^Merge pull request #(\d+)\b/.exec(s);
    let line: string | null;
    if (pr) {
      const title = body.split('\n').map((x) => x.trim()).find(Boolean);
      line = `${title ?? 'Pull request'} (#${pr[1]})`;
    } else if (/^Merge (branch|remote-tracking branch|commit) /.test(s)) {
      line = null;
    } else {
      line = s;
    }
    if (line && !lines.includes(line)) lines.push(line.length > 200 ? `${line.slice(0, 199)}…` : line);
  }
  if (lines.length <= max) return lines;
  const more = lines.length - (max - 1);
  return [...lines.slice(0, max - 1), `…and ${more} more changes`];
}

export function releaseManifest(i: {
  versionName: string; versionCode: number; commit: string; tag: string; repository: string; publishedAt: string; notes: string[];
}): AndroidRelease {
  const base = `https://github.com/${i.repository}/releases`;
  return {
    versionName: i.versionName,
    versionCode: i.versionCode,
    commit: i.commit,
    tag: i.tag,
    apkUrl: `${base}/download/${i.tag}/IntakeGrid.apk`,
    releaseUrl: `${base}/tag/${i.tag}`,
    publishedAt: i.publishedAt,
    notes: i.notes,
  };
}

/** The release page text, in Markdown. */
export function releaseBody(m: AndroidRelease, testFrom: string | null): string {
  return [
    `**Intake Grid ${m.versionName} (build ${m.versionCode})**${testFrom ? ` · test build from \`${testFrom}\`` : ''}`,
    '',
    'Open this page on your phone, tap **IntakeGrid.apk** and install it: it updates the app you have and keeps your data ' +
      '(allow "install unknown apps" for your browser if asked). Settings → About should then show ' +
      `\`Version ${m.versionName} (build ${m.versionCode}) · ${m.commit.slice(0, 7)}\`.`,
    '',
    "### What's new",
    ...(m.notes.length ? m.notes.map((n) => `- ${n}`) : ['- No changes since the previous build.']),
    '',
    `Commit ${m.commit}.`,
  ].join('\n');
}
