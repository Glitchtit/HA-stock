/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Stock's plum ramp: 900 ground (and the ink on orange), 800 surface,
        // 700 raised, 600 lines, 500 faint text, 400 secondary text.
        gray: {
          950: '#0e0813',
          900: '#140c1a',
          800: '#20142a',
          700: '#35233f',
          600: '#4b3657',
          500: '#8f7d9c',
          400: '#b9abc4',
          300: '#e0d3ea',
          200: '#ece3f3',
          100: '#f8f4fb',
        },
        brand: {
          orange: '#ea5410',
          'orange-400': '#f76a26',
        },
        group: { rose: '#a31d5a', clay: '#a93510', sky: '#1c4f9f', teal: '#0a6658' },
        danger: '#ff7667',
        warn: '#f79a45',
        scrim: 'rgba(12, 6, 17, 0.72)',
      },
      fontFamily: {
        sans: ['Archivo', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
