/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Vazirmatn', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          primary: 'var(--md-primary, #087C76)',
          primaryHover: 'var(--md-primary-hover, #065A56)',
          navy: 'var(--md-navy, #142E43)',
          bg: 'var(--md-bg, #F4F7F9)',
          surface: 'var(--md-surface, #FFFFFF)',
          subtle: 'var(--md-surface-subtle, #EEF3F7)',
          border: 'var(--md-border, #D8E2EA)',
          ink: 'var(--md-ink, #14283B)',
          secondary: 'var(--md-ink-secondary, #526779)',
          critical: 'var(--md-critical, #AD293C)',
          warning: 'var(--md-warning, #92510C)',
          success: 'var(--md-success, #176B52)',
        },
      },
      spacing: {
        touch: 'var(--md-touch-min, 48px)',
      },
      borderRadius: {
        card: 'var(--radius-card, 20px)',
        btn: 'var(--radius-btn, 12px)',
      },
      borderWidth: {
        3: '3px',
      },
    },
  },
  plugins: [],
};
