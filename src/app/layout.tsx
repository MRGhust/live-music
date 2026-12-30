import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { LanguageProvider } from '@/lib/i18n';
import { parseAcceptLanguage } from '@/lib/langDetect';
import { ThemeProvider } from '@/lib/theme';
import { AuthProvider } from '@/components/AuthProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'Live Music — لایو میوزیک',
  description:
    'Synchronized low-latency live music listening rooms with smart song recognition, synced lyrics, and real-time chat.',
  icons: {
    icon: '/favicon.png',
    apple: '/logo.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0B0B0D',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const BOOTSTRAP_SCRIPT = `
(function() {
  try {
    var savedLang = window.localStorage.getItem('livemusic_lang');
    var lang = (savedLang === 'fa' || savedLang === 'en') ? savedLang : null;
    if (!lang) {
      var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
      lang = 'en';
      for (var i = 0; i < list.length; i++) {
        var code = String(list[i] || '').toLowerCase();
        if (code.indexOf('fa') === 0 || code.indexOf('prs') === 0 || code.indexOf('per') === 0) { lang = 'fa'; break; }
        if (code.indexOf('en') === 0) { lang = 'en'; break; }
      }
    }
    var dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.documentElement.dataset.lang = lang;

    var savedTheme = window.localStorage.getItem('livemusic_theme');
    var theme = (savedTheme === 'light' || savedTheme === 'dark') ? savedTheme : null;
    if (!theme) {
      theme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    }
    document.documentElement.dataset.theme = theme;
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#F6F4EF' : '#0B0B0D');
  } catch (e) {}
})();
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hdrs = await headers();
  const ssrLang = parseAcceptLanguage(hdrs.get('accept-language'));
  const ssrDir = ssrLang === 'fa' ? 'rtl' : 'ltr';

  return (
    <html
      lang={ssrLang}
      dir={ssrDir}
      data-lang={ssrLang}
      data-theme="dark"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOTSTRAP_SCRIPT }} />
        <link
          rel="preload"
          href="/fonts/vazirmatn-arabic.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/plus-jakarta-sans-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <LanguageProvider initialLang={ssrLang}>
            <AuthProvider>{children}</AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
