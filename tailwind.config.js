/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#F0F5FA',
          100: '#DCE6F2',
          200: '#B8CDE4',
          300: '#89ADD1',
          400: '#5484B6',
          500: '#2E6298',
          600: '#1D4978',
          700: '#133457',
          800: '#0F2942',
          900: '#0A1C2E',
          950: '#06111D',
        },
        accent: {
          50: '#F0F9FF',
          100: '#E0F2FE',
          200: '#BAE6FD',
          300: '#7DD3FC',
          400: '#38BDF8',
          500: '#0EA5E9',
          600: '#0284C7',
          700: '#0369A1',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          muted: '#F8FAFC',
          subtle: '#F1F5F9',
          border: '#E2E8F0',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'Noto Sans Devanagari',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
        display: [
          'Plus Jakarta Sans',
          'Inter',
          'Noto Sans Devanagari',
          'system-ui',
          'sans-serif',
        ],
      },
      borderRadius: {
        card: '1rem',
        'card-lg': '1.25rem',
        control: '0.75rem',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(15, 41, 66, 0.04), 0 4px 12px -2px rgba(15, 41, 66, 0.05)',
        'card-hover': '0 4px 12px -2px rgba(15, 41, 66, 0.08), 0 8px 24px -4px rgba(15, 41, 66, 0.08)',
        shell: '0 1px 0 0 rgba(226, 232, 240, 0.9)',
        nav: '0 -2px 16px -4px rgba(15, 41, 66, 0.08)',
      },
    },
  },
  plugins: [],
};
