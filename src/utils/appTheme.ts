export type ThemePresetId =
  | 'default'
  | 'emerald'
  | 'indigo'
  | 'teal'
  | 'amber'
  | 'crimson'
  | 'violet'
  | 'graphite'
  | 'custom';

export interface AppThemeConfig {
  preset: ThemePresetId;
  customHex: string;
}

export interface ThemePresetDefinition {
  id: Exclude<ThemePresetId, 'custom'>;
  name: string;
  subtitle: string;
  swatchClass: string;
  secondarySwatchClass: string;
  accentScale?: Record<ShadeKey, string>;
  surfaceScale?: Record<ShadeKey, string>;
}

type ShadeKey =
  | '50'
  | '100'
  | '200'
  | '300'
  | '400'
  | '500'
  | '600'
  | '700'
  | '800'
  | '900'
  | '950';

const SHADE_KEYS: ShadeKey[] = [
  '50',
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
  '950',
];

export const THEME_STORAGE_KEY = 'mp_rcc_color_theme';

export const DEFAULT_APP_THEME: AppThemeConfig = {
  preset: 'default',
  customHex: '#1d4ed8',
};

// Static Tailwind scale palettes for curated pre-added themes
const EMERALD_ACCENT: Record<ShadeKey, string> = {
  '50': '#ecfdf5',
  '100': '#d1fae5',
  '200': '#a7f3d0',
  '300': '#6ee7b7',
  '400': '#34d399',
  '500': '#10b981',
  '600': '#059669',
  '700': '#047857',
  '800': '#065f46',
  '900': '#064e3b',
  '950': '#022c22',
};

const INDIGO_ACCENT: Record<ShadeKey, string> = {
  '50': '#eef2ff',
  '100': '#e0e7ff',
  '200': '#c7d2fe',
  '300': '#a5b4fc',
  '400': '#818cf8',
  '500': '#6366f1',
  '600': '#4f46e5',
  '700': '#4338ca',
  '800': '#3730a3',
  '900': '#312e81',
  '950': '#1e1b4b',
};

const TEAL_ACCENT: Record<ShadeKey, string> = {
  '50': '#f0fdfa',
  '100': '#ccfbf1',
  '200': '#99f6e4',
  '300': '#5eead4',
  '400': '#2dd4bf',
  '500': '#14b8a6',
  '600': '#0d9488',
  '700': '#0f766e',
  '800': '#115e59',
  '900': '#134e4a',
  '950': '#042f2e',
};

const AMBER_ACCENT: Record<ShadeKey, string> = {
  '50': '#fffbeb',
  '100': '#fef3c7',
  '200': '#fde68a',
  '300': '#fcd34d',
  '400': '#fbbf24',
  '500': '#f59e0b',
  '600': '#d97706',
  '700': '#b45309',
  '800': '#92400e',
  '900': '#78350f',
  '950': '#451a03',
};

const STONE_SURFACE: Record<ShadeKey, string> = {
  '50': '#fafaf9',
  '100': '#f5f5f4',
  '200': '#e7e5e4',
  '300': '#d6d3d1',
  '400': '#a8a29e',
  '500': '#78716c',
  '600': '#57534e',
  '700': '#44403c',
  '800': '#292524',
  '900': '#1c1917',
  '950': '#0c0a09',
};

const CRIMSON_ACCENT: Record<ShadeKey, string> = {
  '50': '#fff1f2',
  '100': '#ffe4e6',
  '200': '#fecdd3',
  '300': '#fda4af',
  '400': '#fb7185',
  '500': '#f43f5e',
  '600': '#e11d48',
  '700': '#be123c',
  '800': '#9f1239',
  '900': '#881337',
  '950': '#4c0519',
};

const ZINC_SURFACE: Record<ShadeKey, string> = {
  '50': '#fafafa',
  '100': '#f4f4f5',
  '200': '#e4e4e7',
  '300': '#d4d4d8',
  '400': '#a1a1aa',
  '500': '#71717a',
  '600': '#52525b',
  '700': '#3f3f46',
  '800': '#27272a',
  '900': '#18181b',
  '950': '#09090b',
};

const VIOLET_ACCENT: Record<ShadeKey, string> = {
  '50': '#f5f3ff',
  '100': '#ede9fe',
  '200': '#ddd6fe',
  '300': '#c4b5fd',
  '400': '#a78bfa',
  '500': '#8b5cf6',
  '600': '#7c3aed',
  '700': '#6d28d9',
  '800': '#5b21b6',
  '900': '#4c1d95',
  '950': '#2e1065',
};

const GRAPHITE_ACCENT: Record<ShadeKey, string> = {
  '50': '#f8fafc',
  '100': '#f1f5f9',
  '200': '#e2e8f0',
  '300': '#cbd5e1',
  '400': '#94a3b8',
  '500': '#64748b',
  '600': '#475569',
  '700': '#334155',
  '800': '#1e293b',
  '900': '#0f172a',
  '950': '#020617',
};

const NEUTRAL_SURFACE: Record<ShadeKey, string> = {
  '50': '#fafafa',
  '100': '#f5f5f5',
  '200': '#e5e5e5',
  '300': '#d4d4d4',
  '400': '#a3a3a3',
  '500': '#737373',
  '600': '#525252',
  '700': '#404040',
  '800': '#262626',
  '900': '#171717',
  '950': '#0a0a0a',
};

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'default',
    name: 'Default Blue',
    subtitle: 'Original theme',
    swatchClass: 'bg-[#1d4ed8]',
    secondarySwatchClass: 'bg-[#f8fafc]',
  },
  {
    id: 'emerald',
    name: 'Emerald Site',
    subtitle: 'Construction green',
    swatchClass: 'bg-[#047857]',
    secondarySwatchClass: 'bg-[#ecfdf5]',
    accentScale: EMERALD_ACCENT,
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    subtitle: 'Executive indigo',
    swatchClass: 'bg-[#4338ca]',
    secondarySwatchClass: 'bg-[#eef2ff]',
    accentScale: INDIGO_ACCENT,
  },
  {
    id: 'teal',
    name: 'Teal Blueprint',
    subtitle: 'Architectural teal',
    swatchClass: 'bg-[#0f766e]',
    secondarySwatchClass: 'bg-[#f0fdfa]',
    accentScale: TEAL_ACCENT,
  },
  {
    id: 'amber',
    name: 'Warm Amber',
    subtitle: 'Copper & stone',
    swatchClass: 'bg-[#b45309]',
    secondarySwatchClass: 'bg-[#fafaf9]',
    accentScale: AMBER_ACCENT,
    surfaceScale: STONE_SURFACE,
  },
  {
    id: 'crimson',
    name: 'Crimson Steel',
    subtitle: 'Ruby & zinc',
    swatchClass: 'bg-[#be123c]',
    secondarySwatchClass: 'bg-[#fafafa]',
    accentScale: CRIMSON_ACCENT,
    surfaceScale: ZINC_SURFACE,
  },
  {
    id: 'violet',
    name: 'Midnight Violet',
    subtitle: 'Deep violet',
    swatchClass: 'bg-[#6d28d9]',
    secondarySwatchClass: 'bg-[#f5f3ff]',
    accentScale: VIOLET_ACCENT,
  },
  {
    id: 'graphite',
    name: 'Graphite Mono',
    subtitle: 'Neutral charcoal',
    swatchClass: 'bg-[#334155]',
    secondarySwatchClass: 'bg-[#fafafa]',
    accentScale: GRAPHITE_ACCENT,
    surfaceScale: NEUTRAL_SURFACE,
  },
];

export const QUICK_COLOR_SWATCHES: Array<{ label: string; hex: string; swatchClass: string }> = [
  { label: 'Classic Blue', hex: '#1d4ed8', swatchClass: 'bg-[#1d4ed8]' },
  { label: 'Sky Blue', hex: '#0369a1', swatchClass: 'bg-[#0369a1]' },
  { label: 'Teal', hex: '#0f766e', swatchClass: 'bg-[#0f766e]' },
  { label: 'Emerald', hex: '#047857', swatchClass: 'bg-[#047857]' },
  { label: 'Olive', hex: '#4d7c0f', swatchClass: 'bg-[#4d7c0f]' },
  { label: 'Amber', hex: '#b45309', swatchClass: 'bg-[#b45309]' },
  { label: 'Burnt Orange', hex: '#c2410c', swatchClass: 'bg-[#c2410c]' },
  { label: 'Crimson', hex: '#be123c', swatchClass: 'bg-[#be123c]' },
  { label: 'Magenta', hex: '#a21caf', swatchClass: 'bg-[#a21caf]' },
  { label: 'Violet', hex: '#6d28d9', swatchClass: 'bg-[#6d28d9]' },
];

export function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return null;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const norm = normalizeHex(hex) || '#1d4ed8';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) =>
    light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

export function generateColorScaleFromHex(hex: string): Record<ShadeKey, string> {
  const { h, s, l } = hexToHsl(hex);
  const clampSat = (factor: number) => (s < 6 ? s : Math.min(96, s * factor));

  // Keep 700/800 stops readable with crisp white button text even if user picks bright hues
  const isBrightHueBand = h >= 42 && h <= 185;
  const max700L = isBrightHueBand ? 34 : 42;
  const l700 = Math.min(Math.max(l > 55 ? l - 22 : l, 26), max700L);
  const l800 = Math.max(19, l700 - 7);
  const l600 = Math.min(54, Math.max(38, l700 + 8));
  const l500 = Math.min(62, Math.max(46, l600 + 8));

  return {
    '50': hslToHex(h, clampSat(0.75), 96),
    '100': hslToHex(h, clampSat(0.82), 92),
    '200': hslToHex(h, clampSat(0.88), 84),
    '300': hslToHex(h, clampSat(0.92), 74),
    '400': hslToHex(h, clampSat(0.96), 64),
    '500': hslToHex(h, clampSat(1), l500),
    '600': hslToHex(h, clampSat(1.02), l600),
    '700': hslToHex(h, clampSat(1.04), l700),
    '800': hslToHex(h, clampSat(1.02), l800),
    '900': hslToHex(h, clampSat(0.92), Math.max(15, l800 - 6)),
    '950': hslToHex(h, clampSat(0.85), Math.max(10, l800 - 13)),
  };
}

export function loadSavedAppTheme(): AppThemeConfig {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_THEME;
    const parsed = JSON.parse(raw) as Partial<AppThemeConfig>;
    const validPreset =
      parsed.preset === 'custom' || THEME_PRESETS.some((p) => p.id === parsed.preset)
        ? (parsed.preset as ThemePresetId)
        : 'default';
    const customHex = normalizeHex(parsed.customHex || '') || DEFAULT_APP_THEME.customHex;
    return { preset: validPreset, customHex };
  } catch {
    return DEFAULT_APP_THEME;
  }
}

export function applyAppTheme(config: AppThemeConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const clearVars = () => {
    for (const k of SHADE_KEYS) {
      root.style.removeProperty(`--color-blue-${k}`);
      root.style.removeProperty(`--color-slate-${k}`);
    }
  };

  if (config.preset === 'default') {
    clearVars();
    return;
  }

  if (config.preset === 'custom') {
    const scale = generateColorScaleFromHex(config.customHex);
    for (const k of SHADE_KEYS) {
      root.style.setProperty(`--color-blue-${k}`, scale[k]);
      root.style.removeProperty(`--color-slate-${k}`);
    }
    return;
  }

  const presetDef = THEME_PRESETS.find((p) => p.id === config.preset);
  if (!presetDef) {
    clearVars();
    return;
  }

  for (const k of SHADE_KEYS) {
    if (presetDef.accentScale) {
      root.style.setProperty(`--color-blue-${k}`, presetDef.accentScale[k]);
    } else {
      root.style.removeProperty(`--color-blue-${k}`);
    }

    if (presetDef.surfaceScale) {
      root.style.setProperty(`--color-slate-${k}`, presetDef.surfaceScale[k]);
    } else {
      root.style.removeProperty(`--color-slate-${k}`);
    }
  }
}
