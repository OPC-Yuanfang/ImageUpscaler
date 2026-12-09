import { envConfigs } from '..';

export const localeNames: Record<string, string> = {
  en: 'English',
};

export const locales = ['en'];

export const defaultLocale = 'en';

export const localePrefix = 'as-needed' as const;

export const localeDetection = false;

export const localeMessagesPaths = [
  'common',
  'settings',
  'admin',
  'landing',
  'cookies',
  'tools',
];

export const isMultilingual = locales.length > 1;

export const baseUrl = envConfigs.app_url || 'http://localhost:3000';
