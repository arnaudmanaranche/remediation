/**
 * The overlay must never ship UI to end users. Treat anything that is not an
 * explicit production build as development. Both `process.env.NODE_ENV`
 * (webpack/Next, and Vite's define for dependencies) and `import.meta.env.PROD`
 * (Vite app code) are consulted, because bundlers differ.
 */
export function isProduction(): boolean {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'production') return true;
  const meta = import.meta as unknown as { env?: { PROD?: boolean } };
  return meta.env?.PROD === true;
}
