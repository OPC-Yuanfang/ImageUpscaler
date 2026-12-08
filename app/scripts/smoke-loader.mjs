// Redirects the Workers-only `cloudflare:workers` module to the repo's dev
// stub so Node-side smoke scripts can import `@/core/db` outside workerd.
// Mirrors the vite.config.ts alias for non-Workers runtimes.
export async function resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') {
    return next(
      new URL('../src/core/db/cloudflare-workers-stub.ts', import.meta.url)
        .href,
      context
    );
  }
  return next(specifier, context);
}
