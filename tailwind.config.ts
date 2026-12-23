import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        key: {
          DEFAULT: '#FA586A',
          bg: '#FA233B',
          hover: '#FF5F7A',
          pressed: '#FF4661',
          selection: '#C11B2E',
        },
        surface: {
          base: '#0B0B0D',
          elevated: '#161618',
          card: '#1C1C1E',
          panel: '#262628',
        },
      },
      fontFamily: {
        sans: ['var(--font-app)', 'system-ui', '-apple-system', 'sans-serif'],
        fa: ['var(--font-vazirmatn)', 'var(--font-dm-sans)', 'system-ui', 'sans-serif'],
        en: ['var(--font-dm-sans)', 'var(--font-vazirmatn)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        'art-sm': '6px',
        'art-md': '10px',
        'art-lg': '16px',
        'art-xl': '22px',
      },
    },
  },
  plugins: [],
};

export default config;
