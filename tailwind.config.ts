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
        accent: {
          DEFAULT: 'var(--accent)',
          fill: 'var(--accent-fill)',
          hover: 'var(--accent-fill-hover)',
          soft: 'var(--accent-soft)',
        },
      },
      fontFamily: {
        sans: ['var(--font-app)', 'system-ui', '-apple-system', 'sans-serif'],
        fa: ['var(--font-vazirmatn)', 'var(--font-latin)', 'system-ui', 'sans-serif'],
        en: ['var(--font-latin)', 'var(--font-vazirmatn)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        sleeve: '16px',
        'art-sm': '8px',
        'art-md': '12px',
        'art-lg': '16px',
        sheet: '24px',
      },
    },
  },
  plugins: [],
};

export default config;
