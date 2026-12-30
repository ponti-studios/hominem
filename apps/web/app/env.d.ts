/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  readonly VITE_PUBLIC_API_URL: string;
  readonly VITE_CAREER_PDF_WORKER_URL?: string;
  readonly VITE_NEWRELIC_BROWSER_ACCOUNT_ID?: string;
  readonly VITE_NEWRELIC_BROWSER_APP_ID?: string;
  readonly VITE_NEWRELIC_BROWSER_KEY?: string;
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
