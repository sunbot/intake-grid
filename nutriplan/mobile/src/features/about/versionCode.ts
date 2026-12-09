/**
 * Chooses the Android versionCode for a CI build and refuses one that would not install as an update.
 *
 * versionCode = workflow run number + an optional offset (repository variable ANDROID_VERSION_CODE_OFFSET). The run
 * number only grows within one workflow, but it restarts if the workflow file is renamed or the app moves repository;
 * the offset is the escape hatch for that, and this check is what notices it is needed: Android refuses to install a
 * lower versionCode over a higher one, so a build lower than any published "build N" fails instead of shipping.
 * Equal is allowed: re-running the same workflow run rebuilds the same number, which installs over itself.
 */

/** Google Play's ceiling; also a sanity bound for sideloaded builds. */
export const MAX_VERSION_CODE = 2_100_000_000;

/** Highest "build N" among release titles such as "Intake Grid for Android (build 37)". */
export function highestPublishedBuild(titles: readonly string[]): number | null {
  let best: number | null = null;
  for (const t of titles) {
    const m = /\(build (\d+)\b/.exec(t);
    if (m) {
      const n = Number(m[1]);
      if (Number.isSafeInteger(n) && (best === null || n > best)) best = n;
    }
  }
  return best;
}

export type VersionCodeResult = { ok: true; versionCode: number; highest: number | null } | { ok: false; message: string };

export function chooseVersionCode(runNumber: string | number | undefined, offset: string | number | undefined, titles: readonly string[]): VersionCodeResult {
  const run = Number(runNumber);
  const off = offset === undefined || String(offset).trim() === '' ? 0 : Number(offset);
  if (!Number.isInteger(run) || run <= 0) return { ok: false, message: `Run number "${runNumber}" is not a positive whole number.` };
  if (!Number.isInteger(off) || off < 0) return { ok: false, message: `ANDROID_VERSION_CODE_OFFSET "${offset}" must be a whole number of 0 or more.` };
  const versionCode = run + off;
  if (versionCode > MAX_VERSION_CODE) return { ok: false, message: `versionCode ${versionCode} is above Android's limit of ${MAX_VERSION_CODE}.` };
  const highest = highestPublishedBuild(titles);
  if (highest !== null && versionCode < highest) {
    return {
      ok: false,
      message:
        `versionCode ${versionCode} (run ${run} + offset ${off}) is lower than published build ${highest}, so phones would refuse it as an update. ` +
        `Set the repository variable ANDROID_VERSION_CODE_OFFSET to at least ${highest - run} and run the workflow again.`,
    };
  }
  return { ok: true, versionCode, highest };
}
