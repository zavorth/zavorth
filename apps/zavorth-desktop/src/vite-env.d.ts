/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ZAVORTH_STUDIO_PORT?: string
  readonly VITE_ZAVORTH_DEFAULT_LOCALE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
