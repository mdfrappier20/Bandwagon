/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Club branding is injected as CSS variables (see src/lib/brand.ts). Defaults are Bandwagon navy and amber.
        brand: 'rgb(var(--brand) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        onbrand: 'rgb(var(--on-brand) / <alpha-value>)',
        onaccent: 'rgb(var(--on-accent) / <alpha-value>)',
        ink: '#0B1B33',
      },
      borderRadius: { xl: '12px' },
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
}
