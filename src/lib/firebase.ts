/**
 * Optional Firebase anonymous authentication.
 *
 * Anonymous auth is a convenience for future room discovery features; it is
 * never required for private matches. When the VITE_FIREBASE_* variables are
 * missing, this function does nothing. No private server credentials belong
 * in frontend code — only the public Firebase web app config is used.
 */
let started: Promise<string | null> | null = null;

export function initFirebaseAuth(): Promise<string | null> {
  if (started) return started;
  started = (async () => {
    const config = {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
      appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
    };
    if (!config.apiKey || !config.projectId || !config.appId) return null;
    try {
      const { initializeApp, getApps } = await import('firebase/app');
      const { getAuth, signInAnonymously, onAuthStateChanged } = await import('firebase/auth');
      const app = getApps().length ? getApps()[0] : initializeApp(config);
      const auth = getAuth(app);
      const existing = await new Promise<string | null>((resolve) => {
        const stop = onAuthStateChanged(auth, (user) => {
          stop();
          resolve(user ? user.uid : null);
        });
      });
      if (existing) return existing;
      const cred = await signInAnonymously(auth);
      return cred.user.uid;
    } catch (e) {
      console.warn('[firebase] Anonymous auth is optional and was skipped:', e instanceof Error ? e.message : e);
      return null;
    }
  })();
  return started;
}
