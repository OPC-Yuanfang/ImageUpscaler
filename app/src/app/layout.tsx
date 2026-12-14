import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { getLocale } from 'next-intl/server';
import { ThemeProvider } from 'next-themes';

import { envConfigs } from '@/config';
import { baseUrl } from '@/config/locale';
import { Ads } from '@/components/ads';
import { Analytics } from '@/components/analytics';
import { SiteEvents } from '@/components/analytics/site-events';
import { ConsentProvider } from '@/components/consent/consent-provider';
import { CustomerService } from '@/components/customer-service';
import { GoogleOneTap } from '@/components/google-one-tap';
import { Toaster } from '@/components/ui/sonner';

import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });

const title = 'Free AI Image Upscaler Online — Real-ESRGAN in Your Browser';
const description =
  'Upscale and enhance photos up to 4× with Real-ESRGAN AI running 100% locally in your browser. Free, no sign-up, no watermarks, batch up to 10 images with ZIP export. PNG, JPG and WebP supported.';

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: title,
    template: `%s · ${envConfigs.app_name}`,
  },
  description,
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
    apple: '/favicon.svg',
  },
  openGraph: {
    type: 'website',
    siteName: envConfigs.app_name,
    title,
    description,
    url: baseUrl,
    images: [
      {
        url: '/og/index.jpg',
        width: 1200,
        height: 630,
        alt: 'ImageUpscaler — free Real-ESRGAN image upscaling in your browser',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/og/index.jpg'],
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        {/* ConsentProvider must wrap every gated-script consumer (Ads,
            Analytics) — they live outside ThemeProvider. The banner itself
            is rendered from the [locale] layout where i18n is available. */}
        <ConsentProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            {children}
            <Toaster position="top-center" richColors />
            <GoogleOneTap />
          </ThemeProvider>
          <Ads />
          <Analytics />
          {/* site_events: the one measurement client — page_view and the
              plan's key events, posted to /api/_site/events on every route. */}
          <SiteEvents />
          <CustomerService />
        </ConsentProvider>
      </body>
    </html>
  );
}
