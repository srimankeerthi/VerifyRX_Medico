/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_GROQ_API_KEY?: string;
  readonly VITE_X402_PROXY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
