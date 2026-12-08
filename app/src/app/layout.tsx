import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { getLocale } from 'next-intl/server';
import { ThemeProvider } from 'next-themes';

import { envConfigs } from '@/config';
import { baseUrl } from '@/config/locale';
import { Ads } from '@/components/ads';
import { Analytics } from '@/components/analytics';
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
        url: '/samples/general-after.webp',
        width: 1280,
        height: 960,
        alt: 'Before and after comparison of a photo upscaled 4× with Real-ESRGAN',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/samples/general-after.webp'],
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
          <CustomerService />
        </ConsentProvider>
      </body>
    </html>
  );
}
