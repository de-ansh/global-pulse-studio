/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
      // Semantic colours. ok / warn / bad mean status only and always sit beside a word.
      colors: {
        page: '#0B0F14',
        surface: '#121921',
        raised: '#1C2631',
        line: '#26323E',
        edge: '#617283', // control borders: 3:1 on page and surface
        ink: '#E9EEF3',
        muted: '#A3B0BD',
        accent: { DEFAULT: '#62CFEA', strong: '#8ADDF2' },
        ok: '#7BD3A0',
        warn: '#F2BF66',
        bad: '#FF9A94',
      },
    },
  },
  plugins: [],
};
