/** The link is never navigated to or used as an API origin when pasted. */
export function invitationCode(input: string): string {
  const value = input.trim().split('#invite=').pop() ?? '';
  return /^[0-9a-f]{32}$/i.test(value) ? value.toUpperCase() : '';
}

// Keep a link across Firebase popup fallback redirects, only for this browser tab.
const key = 'pendingInvitation';
let pending = '';
const listeners = new Set<() => void>();

export const pendingInvitation = () => pending;
export function subscribeInvitation(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function takeInvitation(): string {
  if (typeof window === 'undefined' || !window.location) return '';
  const fragment = window.location.hash;
  if (fragment?.startsWith('#invite=')) {
    pending = invitationCode(fragment) || 'invalid';
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    try {
      window.sessionStorage.removeItem(key);
      if (pending !== 'invalid') window.sessionStorage.setItem(key, pending);
    } catch { /* Storage disabled. Keep the code in memory until the page closes. */ }
  } else if (!pending) {
    try { pending = window.sessionStorage.getItem(key) ?? ''; } catch { /* Storage disabled. */ }
  }
  listeners.forEach((listener) => listener());
  return pending;
}

export function clearInvitation() {
  pending = '';
  listeners.forEach((listener) => listener());
  if (typeof window === 'undefined' || !window.location) return;
  try { window.sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
}

// Imported by the app entry point before routing or Firebase sign-in starts.
takeInvitation();
if (typeof window !== 'undefined' && window.location && typeof window.addEventListener === 'function') {
  // Browsers fire popstate before hashchange. Strip the fragment before Expo snapshots it.
  const capture = () => {
    if (window.location.hash?.startsWith('#invite=')) takeInvitation();
  };
  window.addEventListener('popstate', capture, true);
  window.addEventListener('hashchange', capture, true);
}
