/**
 * "Am I up to date?" for Settings: compares the installed Android build with the newest published one, which the server
 * reads from the release manifest (`GET /api/app/android`, docs/DEPLOY.md "Versions and releases"). The build number
 * decides, because it is what Android itself compares when installing; the version name is what people read.
 */

/** The newest published build, as the server reports it (an `AndroidRelease` from release.ts). */
export type LatestRelease = {
  versionName: string;
  versionCode: number;
  commit: string;
  tag: string;
  apkUrl: string;
  releaseUrl: string;
  publishedAt: string | null;
  notes: string[];
};

export type UpdateState =
  /** The newest build couldn't be read: offer the plain "latest" download, claim nothing. */
  | { kind: 'unknown' }
  /** Web, or an Android build that doesn't know its own number (a development build): offer the newest. */
  | { kind: 'offer'; latest: LatestRelease }
  | { kind: 'current'; latest: LatestRelease }
  | { kind: 'available'; latest: LatestRelease }
  /** This phone has a newer build than the newest published one (a test build from a branch). */
  | { kind: 'ahead'; latest: LatestRelease };

export function updateState(platform: string, installedBuild: number | null, latest: LatestRelease | null | undefined): UpdateState {
  if (!latest) return { kind: 'unknown' };
  if (platform !== 'android' || installedBuild === null) return { kind: 'offer', latest };
  if (installedBuild === latest.versionCode) return { kind: 'current', latest };
  return installedBuild < latest.versionCode ? { kind: 'available', latest } : { kind: 'ahead', latest };
}

export const versionLabel = (r: Pick<LatestRelease, 'versionName' | 'versionCode'>) => `${r.versionName} (build ${r.versionCode})`;

/** What the Settings row says, and where its download goes. */
export function updateRow(s: UpdateState, platform: string, fallbackUrl: string): { title: string; hint: string; url: string; showNotes: boolean } {
  const android = platform === 'android';
  switch (s.kind) {
    case 'unknown':
      return android
        ? { title: 'Update the Android app', hint: 'Downloads the newest version. Open it to install over this one; your data stays.', url: fallbackUrl, showNotes: false }
        : { title: 'Get the Android app', hint: 'Downloads IntakeGrid.apk for Android phones. Open it on the phone and allow installing from your browser when asked.', url: fallbackUrl, showNotes: false };
    case 'offer':
      return android
        ? { title: `Get version ${versionLabel(s.latest)}`, hint: 'The newest published build. Open it to install over this one; your data stays.', url: s.latest.apkUrl, showNotes: true }
        : { title: 'Get the Android app', hint: `Version ${versionLabel(s.latest)}. Open IntakeGrid.apk on the phone and allow installing from your browser when asked.`, url: s.latest.apkUrl, showNotes: true };
    case 'current':
      return { title: 'You’re up to date', hint: `Version ${versionLabel(s.latest)} is the newest. Tap to download it again.`, url: s.latest.apkUrl, showNotes: false };
    case 'available':
      return { title: `Update to version ${versionLabel(s.latest)}`, hint: 'Downloads the new version. Open it to install over this one; your data stays.', url: s.latest.apkUrl, showNotes: true };
    case 'ahead':
      return { title: 'You have a test build', hint: `It’s newer than the newest published version, ${versionLabel(s.latest)}. Tap to download that one instead.`, url: s.latest.apkUrl, showNotes: false };
  }
}
