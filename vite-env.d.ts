/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AURI_WORKER_URL?: string;
  readonly VITE_WEB_PUSH_PUBLIC_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// The Firebase SDK is loaded straight from the gstatic CDN (see firebase.ts).
// There is no local package to read types from, so these modules are typed loosely.
declare module 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
declare module 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
declare module 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
