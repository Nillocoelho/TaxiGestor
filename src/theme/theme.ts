/** Design tokens, mirrored from the approved prototype (docs/prototipo/TaxiGestor.html). */

export const palette = {
  light: {
    bg: '#E9EEEA',
    surface: '#FFFFFF',
    surface2: '#F3F6F4',
    ink: '#1D2225',
    ink2: '#5A645F',
    line: '#DCE3DE',
    green: '#17804A',
    greenSoft: '#DDF1E5',
    onGreen: '#FFFFFF',
    graphite: '#262B2F',
    onGraphite: '#F2F5F3',
    graphiteMuted: '#9DA8A2',
    blue: '#2560C6',
    blueSoft: '#DFE8FA',
    orange: '#C9650F',
    orangeSoft: '#FBE8D5',
    red: '#BC3B33',
    redSoft: '#F8E0DE',
    seatFree: '#CBD3CE',
    glass: '#AFC4CF',
    overlay: 'rgba(0,0,0,0.38)',
  },
  dark: {
    bg: '#0E1210',
    surface: '#171C1A',
    surface2: '#1F2522',
    ink: '#E6ECE8',
    ink2: '#9AA69F',
    line: '#2C3531',
    green: '#3FBB76',
    greenSoft: '#173726',
    onGreen: '#06140C',
    graphite: '#0A0D0C',
    onGraphite: '#E6ECE8',
    graphiteMuted: '#8B958F',
    blue: '#6E9EF0',
    blueSoft: '#1B2943',
    orange: '#EE9A4B',
    orangeSoft: '#3A2714',
    red: '#EC716A',
    redSoft: '#3D1D1B',
    seatFree: '#47514C',
    glass: '#3D5260',
    overlay: 'rgba(0,0,0,0.6)',
  },
} as const;

export type Colors = { [K in keyof (typeof palette)['light']]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 } as const;

export const type = {
  display: { fontSize: 28, fontWeight: '800' as const, letterSpacing: -0.5 },
  title: { fontSize: 20, fontWeight: '700' as const },
  big: { fontSize: 22, fontWeight: '700' as const },
  body: { fontSize: 16, fontWeight: '400' as const },
  bodyStrong: { fontSize: 16, fontWeight: '600' as const },
  small: { fontSize: 14, fontWeight: '400' as const },
  label: { fontSize: 12, fontWeight: '700' as const, letterSpacing: 0.8, textTransform: 'uppercase' as const },
  tiny: { fontSize: 12, fontWeight: '600' as const },
};

/** Minimum touch target for a driver using the phone quickly. */
export const TOUCH = 52;

/** App identity in one place so the name or brand can change later without hunting. */
export const BRAND = {
  name: 'TaxiGestor',
  tagline: 'Seu táxi organizado',
};
