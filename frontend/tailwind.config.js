/** AXIOM HealthAI design tokens. Every colour is a CSS variable (see src/index.css) so light/dark mode and accent colours switch in one place. */
const token = (name) => `rgb(var(--${name}-rgb) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: token('brand'),
          50: token('brand-50'),
          100: token('brand-100'),
          600: token('brand-600'),
          700: token('brand-700'),
          contrast: token('brand-contrast'),
          fill: token('brand-fill'), // solid brand surfaces that carry white text (buttons, gradients)
          'fill-2': token('brand-fill-2'),
        },
        glow: token('glow'),
        gold: { DEFAULT: token('gold'), 50: token('gold-50') },
        cyan: { DEFAULT: token('glow'), 50: token('brand-50') }, // legacy alias
        navy: { DEFAULT: token('navy'), 800: token('navy-800'), 700: token('navy-700'), 600: token('navy-600'), 300: token('navy-300') },
        page: token('page'),
        surface: { DEFAULT: token('surface'), 2: token('surface-2') },
        line: token('line'),
        ink: { DEFAULT: token('ink'), soft: token('ink-soft'), muted: token('ink-muted'), faint: token('ink-faint') },
        success: { DEFAULT: token('success'), 50: token('success-50') },
        warning: { DEFAULT: token('warning'), 50: token('warning-50'), ink: token('warning-ink') },
        danger: { DEFAULT: token('danger'), 50: token('danger-50'), fill: token('danger-fill') },
      },
      fontFamily: { sans: ['"Manrope Variable"', 'Manrope', 'system-ui', 'sans-serif'], display: ['"Fraunces Variable"', 'Fraunces', 'Georgia', 'serif'] },
      fontSize: { xs: ['0.75rem', '1.1rem'], sm: ['0.875rem', '1.35rem'], base: ['0.9375rem', '1.5rem'], lg: ['1.0625rem', '1.6rem'], xl: ['1.25rem', '1.75rem'], '2xl': ['1.625rem', '2.1rem'], '3xl': ['2rem', '2.5rem'] },
      borderRadius: { lg: '10px', xl: '14px', '2xl': '22px', '3xl': '30px' },
      boxShadow: {
        card: '0 1px 2px rgb(var(--shadow-rgb) / .05), 0 6px 18px -8px rgb(var(--shadow-rgb) / .10)',
        'card-hover': '0 2px 4px rgb(var(--shadow-rgb) / .05), 0 14px 30px -10px rgb(var(--shadow-rgb) / .18)',
        pop: '0 18px 48px -12px rgb(var(--shadow-rgb) / .38)',
        brand: '0 8px 20px -8px rgb(var(--brand-fill-rgb) / .55)',
        'brand-strong': '0 12px 26px -8px rgb(var(--brand-fill-rgb) / .65)',
      },
      keyframes: {
        draw: { from: { strokeDashoffset: '1' }, to: { strokeDashoffset: '0' } },
        pop: { from: { opacity: '0', transform: 'translateY(-4px) scale(.98)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { draw: 'draw 2.6s cubic-bezier(.4,0,.2,1) .2s both', pop: 'pop .14s ease-out both' },
    },
  },
  plugins: [],
};
