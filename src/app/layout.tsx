import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { LanguageProvider } from '@/lib/i18n';
import { parseAcceptLanguage } from '@/lib/langDetect';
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
  themeColor: '#0A0A0D',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const LANG_INIT_SCRIPT = `
(function() {
  try {
    var saved = window.localStorage.getItem('livemusic_lang');
    var lang = (saved === 'fa' || saved === 'en') ? saved : null;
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
      className="dark"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANG_INIT_SCRIPT }} />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&display=swap"
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-[#FA586A]/35 selection:text-white">
        <LanguageProvider initialLang={ssrLang}>
          <AuthProvider>{children}</AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
