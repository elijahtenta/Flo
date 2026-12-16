import { useColorScheme } from 'react-native';

// A green and purple scheme on frosted glass. Buying is green and selling is purple, so the data
// colours are the theme colours; a buy or sell is always also marked by its label, its arrow or
// its position, never by colour alone.
//
// The page is a soft wash of colour (`backdrop`) with a few glowing patches (`orbs`, placed as
// fractions of the screen). Panels are panes of glass over it: `blurTint` and `blurIntensity`
// set the frosting, `glass` is a faint tint laid over the blur, `rim` the soft edge and `shine`
// the highlight along the top edge. `well` is a shallow recess inside a pane. `surface` is the
// opaque stand-in for a pane, for rings around chart markers. `onSeries` is text set on a buy or
// sell colour.
export const palettes = {
  light: {
    page: '#ebe4fb',
    backdrop: ['#e2d6ff', '#efeafc', '#cdf3e1'],
    orbs: [
      { x: 0.08, y: 0.06, r: 0.62, color: '#a78bfa', opacity: 0.6 },
      { x: 0.98, y: 0.3, r: 0.55, color: '#34d399', opacity: 0.42 },
      { x: 0.12, y: 0.7, r: 0.6, color: '#6ee7b7', opacity: 0.45 },
      { x: 0.92, y: 0.96, r: 0.6, color: '#c084fc', opacity: 0.45 },
    ],
    blurTint: 'systemUltraThinMaterialLight',
    blurIntensity: 60,
    glass: 'rgba(255,255,255,0.30)',
    rim: 'rgba(255,255,255,0.85)',
    shine: 'rgba(255,255,255,0.95)',
    well: 'rgba(255,255,255,0.38)',
    raised: 'rgba(255,255,255,0.78)',
    lift: '0 10px 28px rgba(60,30,120,0.16)',
    surface: '#f3eefd',
    text: '#1c1233',
    text2: 'rgba(44,26,84,0.70)',
    grid: 'rgba(44,26,84,0.10)',
    axis: 'rgba(44,26,84,0.28)',
    border: 'rgba(44,26,84,0.12)',
    wash: 'rgba(44,26,84,0.07)',
    buy: '#0b8f63',
    sell: '#7c3aed',
    price: '#35215f',
    onSeries: '#ffffff',
    good: '#0b8f63',
    warn: '#d97706',
    crit: '#dc2f55',
  },
  dark: {
    page: '#120a26',
    backdrop: ['#1d0e3f', '#100f2e', '#052b23'],
    orbs: [
      { x: 0.08, y: 0.06, r: 0.62, color: '#8b5cf6', opacity: 0.6 },
      { x: 0.98, y: 0.3, r: 0.55, color: '#10b981', opacity: 0.45 },
      { x: 0.12, y: 0.7, r: 0.6, color: '#34d399', opacity: 0.3 },
      { x: 0.92, y: 0.96, r: 0.6, color: '#a855f7', opacity: 0.5 },
    ],
    blurTint: 'systemUltraThinMaterialDark',
    blurIntensity: 55,
    glass: 'rgba(255,255,255,0.06)',
    rim: 'rgba(255,255,255,0.22)',
    shine: 'rgba(255,255,255,0.45)',
    well: 'rgba(8,4,24,0.28)',
    raised: 'rgba(255,255,255,0.16)',
    lift: '0 10px 28px rgba(4,0,16,0.38)',
    surface: '#241a3f',
    text: '#f4f0ff',
    text2: 'rgba(232,224,255,0.70)',
    grid: 'rgba(255,255,255,0.10)',
    axis: 'rgba(255,255,255,0.26)',
    border: 'rgba(255,255,255,0.12)',
    wash: 'rgba(255,255,255,0.10)',
    buy: '#3ddc97',
    sell: '#b98cff',
    price: '#e6dcff',
    onSeries: '#150a2b',
    good: '#3ddc97',
    warn: '#fbbf24',
    crit: '#ff6b81',
  },
};

export function useTheme() {
  return useColorScheme() === 'dark' ? palettes.dark : palettes.light;
}

// Every digit the same width, so a number does not shift as it changes.
export const tabular = { fontVariant: ['tabular-nums'] };
