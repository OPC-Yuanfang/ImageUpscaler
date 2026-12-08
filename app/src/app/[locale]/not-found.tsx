/**
 * Static 404 fallback — deliberately avoids next-intl and the i18n Link.
 * Requests for missing static assets (e.g. /nonexistent.png) render this
 * outside any locale/provider context; an Intl-dependent component would
 * turn a plain 404 into a 500.
 */
export default function NotFound() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-6xl font-bold tracking-tight">404</h1>
      <p className="text-muted-foreground max-w-md">
        The page you&apos;re looking for doesn&apos;t exist or has moved.
      </p>
      <a
        href="/"
        className="text-primary text-sm underline underline-offset-4 hover:opacity-80"
      >
        Back to the upscaler
      </a>
    </div>
  );
}
