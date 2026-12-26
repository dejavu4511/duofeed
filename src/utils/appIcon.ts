import type { AppIconId } from '../core/types';

export interface AppIconOption {
  id: AppIconId;
  name: string;
  tagline: string;
  previewSrc: string;
  faviconSrc: string;
  manifestSrc: string;
  badgeText?: string;
}

export const APP_ICON_STORAGE_KEY = 'duofeed:app-icon';

export const APP_ICON_OPTIONS: readonly AppIconOption[] = [
  {
    id: 'editorial',
    name: 'Emerald Spread',
    tagline: 'เขียวมรกต · หน้าหนังสือพิมพ์พับกลาง + RSS + ดาว AI',
    previewSrc: '/icons/editorial-180.png',
    faviconSrc: '/icons/editorial-64.png',
    manifestSrc: '/manifest-editorial.webmanifest',
    badgeText: 'แนะนำ',
  },
  {
    id: 'modern',
    name: 'Modern Duo',
    tagline: 'เขียวเข้มมินิมอล · จอพับ 2 บาน + RSS + กระจกฝ้า AI',
    previewSrc: '/icons/modern-180.png',
    faviconSrc: '/icons/modern-64.png',
    manifestSrc: '/manifest-modern.webmanifest',
  },
  {
    id: 'newsprint',
    name: 'PaperDuo Press',
    tagline: 'กระดาษหนังสือพิมพ์ PaperDuo · ตราเขียว RSS + ดาว AI',
    previewSrc: '/icons/newsprint-180.png',
    faviconSrc: '/icons/newsprint-64.png',
    manifestSrc: '/manifest-newsprint.webmanifest',
  },
] as const;

export function isAppIconId(value: unknown): value is AppIconId {
  return value === 'editorial' || value === 'modern' || value === 'newsprint';
}

export function getAppIconOption(id: AppIconId): AppIconOption {
  return APP_ICON_OPTIONS.find((opt) => opt.id === id) ?? APP_ICON_OPTIONS[0];
}

/**
 * Updates DOM `<link rel="apple-touch-icon">`, favicon, and web manifest dynamically
 * so Safari's "Add to Home Screen" and browser tabs immediately reflect the chosen icon.
 */
export function applyAppIcon(id: AppIconId): void {
  const option = getAppIconOption(id);

  try {
    localStorage.setItem(APP_ICON_STORAGE_KEY, option.id);
  } catch {
    // Ignore privacy mode storage restrictions
  }

  if (typeof document === 'undefined') return;

  const head = document.head;

  // Replace apple-touch-icon element so iOS Safari notices the updated PNG URL cleanly
  const oldApple = document.getElementById('apple-touch-icon-link');
  const nextApple = document.createElement('link');
  nextApple.id = 'apple-touch-icon-link';
  nextApple.rel = 'apple-touch-icon';
  nextApple.setAttribute('sizes', '180x180');
  nextApple.href = option.previewSrc;
  if (oldApple) {
    oldApple.replaceWith(nextApple);
  } else {
    head.appendChild(nextApple);
  }

  const fav = document.getElementById('favicon-link') as HTMLLinkElement | null;
  if (fav) {
    fav.href = option.faviconSrc;
  }

  const manifest = document.getElementById('manifest-link') as HTMLLinkElement | null;
  if (manifest) {
    manifest.href = option.manifestSrc;
  }
}
