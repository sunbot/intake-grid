import type { BuildEnv } from '@/features/about/buildInfo';

/**
 * Build provenance CI sets before bundling (see .github/workflows/nutriplan-android.yml and the Dockerfile).
 * Each variable is read by its full static name so Metro inlines the value into the bundle; nothing here is a secret.
 */
export const buildEnv: BuildEnv = {
  gitSha: process.env.EXPO_PUBLIC_GIT_SHA,
  buildNumber: process.env.EXPO_PUBLIC_BUILD_NUMBER,
  buildId: process.env.EXPO_PUBLIC_BUILD_ID,
  buildRef: process.env.EXPO_PUBLIC_BUILD_REF,
};
