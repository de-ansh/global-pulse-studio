/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'] },
      fontSize: { base: ['0.9375rem', '1.5rem'] },
      // Semantic colours. ok / warn / bad mean status only and always sit beside a word.
      colors: {
        page: '#F4F6F8',
        surface: '#FFFFFF',
        raised: '#EDF1F5',
        line: '#DDE3E9',
        edge: '#7D8A97', // control borders: 3:1 on white
        ink: '#17212B',
        muted: '#53606D',
        accent: { DEFAULT: '#0B5CAD', strong: '#084785', soft: '#E6F0FA' },
        nav: { DEFAULT: '#10233B', raised: '#1E3655', land: '#3A5675', ink: '#C9D5E3' },
        ok: { DEFAULT: '#17663F', soft: '#E3F3EA' },
        warn: { DEFAULT: '#7A4B00', soft: '#FDF1D8' },
        bad: { DEFAULT: '#A5211A', soft: '#FCE8E6' },
        idle: '#E9EDF1',
      },
    },
  },
  plugins: [],
};
