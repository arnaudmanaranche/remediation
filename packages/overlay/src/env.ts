/**
 * The overlay must never ship UI to end users. Treat anything that is not an
 * explicit production build as development. Both `process.env.NODE_ENV`
 * (webpack/Next, and Vite's define for dependencies) and `import.meta.env.PROD`
 * (Vite app code) are consulted, because bundlers differ.
 */
export function isProduction(): boolean {
  // Literal `process.env.NODE_ENV` — bundlers (webpack, Next, Vite) replace exactly this
  // expression. `process.env?.NODE_ENV` or a `typeof process` guard is not replaced, and in
  // the browser `process` is undefined, so that form would silently report "not production".
  // Where it is not replaced and `process` doesn't exist, the ReferenceError is caught.
  try {
    if (process.env.NODE_ENV === 'production') return true;
  } catch {
    // no `process` here; fall through to the Vite check
  }
  // Written as the exact expression `import.meta.env.PROD` (no alias, no cast at the
  // access site): Vite replaces it statically, and an alias would hide it from the bundler
  // so the guard would read `undefined` in a production build and fail open.
  try {
    return import.meta.env.PROD === true;
  } catch {
    return false; // not running under Vite: `import.meta.env` is undefined
  }
}
