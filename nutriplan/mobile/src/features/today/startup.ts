// Durations only, in memory. Start after Firebase has supplied the user so manual sign-in time is excluded.
let accessStart = 0;
let accessEnd = 0;
let result: { access: number; diary: number } | undefined;

export function startAccess() {
  result = undefined;
  accessEnd = 0;
  accessStart = performance.now();
}

export function accessReady() {
  accessEnd = performance.now();
}

export function todayReady() {
  if (!result && accessEnd) {
    result = { access: Math.round(accessEnd - accessStart), diary: Math.round(performance.now() - accessEnd) };
  }
}

export const startupTiming = () => result;
