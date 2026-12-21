import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Primary: deep trust green — ledger / accountability / "money is safe"
        karmic: {
          50: '#edf7f3',
          100: '#d2ecdf',
          200: '#a6d9c0',
          300: '#71c09e',
          400: '#45a67e',
          500: '#298a65',
          600: '#1c7052',
          700: '#175943',
          800: '#134636',
          900: '#0f4c3a',
          950: '#082a20',
        },
        // Accent: warm amber — wages, earnings, highlights
        wage: {
          50: '#fff8ec',
          100: '#ffecc9',
          200: '#ffd88d',
          300: '#ffbd4f',
          400: '#ffa31f',
          500: '#f98307',
          600: '#dd6202',
          700: '#b74406',
          800: '#94350c',
          900: '#7a2d0e',
        },
        // Status colors
        success: '#1c7052',
        warning: '#dd6202',
        danger: '#c0372b',
        info: '#2563a8',
        ink: {
          50: '#f6f7f8',
          100: '#eceef1',
          200: '#d5dae0',
          300: '#b0bac5',
          400: '#8694a3',
          500: '#687687',
          600: '#525f6f',
          700: '#434d5a',
          800: '#39414c',
          900: '#333942',
          950: '#20242b',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(15, 76, 58, 0.04), 0 1px 3px 0 rgba(15, 76, 58, 0.08)',
        'card-hover': '0 4px 8px -2px rgba(15, 76, 58, 0.08), 0 2px 4px -2px rgba(15, 76, 58, 0.06)',
        popover: '0 10px 30px -8px rgba(15, 23, 20, 0.18)',
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.1rem',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-up': 'slideUp 0.25s ease-out',
        'pulse-dot': 'pulseDot 1.6s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseDot: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
