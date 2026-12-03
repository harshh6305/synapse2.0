/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        synapse: {
          ice: '#F2F7FD',
          sky: '#38BDF8',
          azure: '#0EA5E9',
          deepSky: '#0284C7',
          slate: '#0F172A',
          slateMuted: '#64748B',
          success: '#10B981',
          warning: '#F59E0B',
          error: '#EF4444',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      boxShadow: {
        glass:
          '0 12px 32px -10px rgba(15, 23, 42, 0.08), 0 2px 8px -2px rgba(14, 165, 233, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
        'glass-dark':
          '0 16px 40px -12px rgba(2, 6, 23, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
        'neu-raised':
          '5px 5px 12px rgba(148, 163, 184, 0.22), -5px -5px 12px rgba(255, 255, 255, 0.92)',
        'neu-raised-dark':
          '5px 5px 12px rgba(2, 6, 23, 0.65), -4px -4px 10px rgba(51, 65, 85, 0.22)',
        'neu-inset':
          'inset 3px 3px 7px rgba(148, 163, 184, 0.22), inset -3px -3px 7px rgba(255, 255, 255, 0.9)',
        'neu-inset-dark':
          'inset 3px 3px 8px rgba(2, 6, 23, 0.68), inset -2px -2px 6px rgba(51, 65, 85, 0.2)',
      },
    },
  },
  plugins: [],
}
