// Vite exposes `import.meta.env`; declare just the field we read so we don't depend on vite/client types.
interface ImportMeta {
  readonly env: { readonly PROD?: boolean };
}
