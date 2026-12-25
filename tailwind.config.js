/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bauhaus: {
          bg: '#f5f5f1',
          surface: '#e4e4df',
          ink: '#151515',
          yellow: '#f4c20d',
          red: '#c8261b',
          blue: '#17499d',
          white: '#ffffff',
        },
      },
      fontFamily: {
        sans: ['"Jost"', '"Futura"', '"Century Gothic"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderWidth: {
        DEFAULT: '2px',
        2: '2px',
        3: '3px',
      },
      borderRadius: {
        none: '0px',
      },
    },
  },
  plugins: [],
};
