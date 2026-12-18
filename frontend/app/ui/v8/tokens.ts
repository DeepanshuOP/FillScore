/**
 * Design v8 tokens: the one list the design-lab system page prints and `tokens.test.ts` checks against `v8.css`.
 * The CSS file is what the browser reads; this file is what the tests and the system page read. A test fails when they differ.
 * Reference measurements: docs/design/v8/REFERENCE.md. Rules: docs/design/v8/SYSTEM.md.
 */

export type ColorToken = { name: string; light: string; dark: string; role: string }

/** Solid colours only (#RRGGBB), so WCAG ratios can be computed. Translucent layers are derived in CSS from these. */
export const V8_COLORS: ColorToken[] = [
  { name: 'page', light: '#FFFFFF', dark: '#0C0C0D', role: 'Page ground' },
  { name: 'card', light: '#FFFFFF', dark: '#131315', role: 'Outer card and window content' },
  { name: 'stage', light: '#F3F4F6', dark: '#1A1A1D', role: 'Grey stage behind a small working UI' },
  { name: 'tray', light: '#F5F5F5', dark: '#18181B', role: 'Nav tray (drawn at 72% over the page)' },
  { name: 'ink', light: '#242424', dark: '#F4F4F5', role: 'Text, dark button, fill marker' },
  { name: 'ink-on', light: '#FFFFFF', dark: '#111113', role: 'Text on an ink fill' },
  { name: 'muted', light: '#5F6570', dark: '#A1A1AA', role: 'Secondary text' },
  { name: 'faint', light: '#767B86', dark: '#8A8A93', role: 'Large or non-essential text (3:1 floor)' },
  { name: 'hairline', light: '#E5E7EB', dark: '#2A2A2E', role: 'Decorative 1 px border' },
  { name: 'edge', light: '#737985', dark: '#6B6B75', role: 'Border of a control (3:1 against the page)' },
  { name: 'focus', light: '#2563EB', dark: '#7DB0FF', role: 'Keyboard focus ring' },
  { name: 'buy', light: '#1F5FD6', dark: '#78AEFF', role: 'Buyer-initiated print' },
  { name: 'sell', light: '#B8530A', dark: '#FF9F5A', role: 'Seller-initiated print' },
  { name: 'ok', light: '#15803D', dark: '#4ADE80', role: 'Status dot with a text label' },
  { name: 'warn', light: '#B42318', dark: '#FF8A7A', role: 'Error text' },
]

export type ScaleToken = { name: string; value: string; role: string }

export const V8_RADII: ScaleToken[] = [
  { name: 'r-chip', value: '7px', role: 'Small field inside a chip' },
  { name: 'r-control', value: '10px', role: 'Tab, code tab, small control' },
  { name: 'r-button', value: '12px', role: 'Nav and small buttons' },
  { name: 'r-button-lg', value: '14px', role: 'Hero buttons, working UI inside a stage' },
  { name: 'r-window', value: '12px', role: 'App window' },
  { name: 'r-frame', value: '16px', role: 'Frame that holds a window and the inline chip' },
  { name: 'r-tray', value: '18px', role: 'Nav tray, stage inside a card' },
  { name: 'r-card', value: '22px', role: 'Outer card, FAQ row' },
  { name: 'r-plate', value: '28px', role: 'Large plate around a window' },
]

export const V8_SPACING: ScaleToken[] = [
  { name: 's-1', value: '4px', role: 'Rail padding' },
  { name: 's-2', value: '8px', role: 'Card padding around a stage' },
  { name: 's-3', value: '12px', role: '' },
  { name: 's-4', value: '16px', role: 'Gap between cards and buttons' },
  { name: 's-5', value: '24px', role: '' },
  { name: 's-6', value: '32px', role: '' },
  { name: 's-7', value: '56px', role: 'Headline to content' },
  { name: 's-8', value: '96px', role: 'Hero bottom' },
  { name: 's-9', value: '128px', role: 'Section' },
]

export const V8_TYPE: Array<{ name: string; font: string; size: string; line: string; tracking: string; weight: number; role: string }> = [
  { name: 'display', font: 'Cal Sans', size: 'clamp(2.625rem, 1.2rem + 5vw, 5rem)', line: '1.08', tracking: '-0.01em', weight: 700, role: 'Hero headline (80 px at 1440, 42 px at 390)' },
  { name: 'h2', font: 'Cal Sans', size: 'clamp(2.125rem, 1.4rem + 2.6vw, 3.5rem)', line: '1.05', tracking: '-0.01em', weight: 700, role: 'Section headline (56 px, 34 px)' },
  { name: 'h3', font: 'Cal Sans', size: '1.0625rem', line: '1.3', tracking: '-0.01em', weight: 700, role: 'Card title (17 px)' },
  { name: 'lead', font: 'Geist', size: 'clamp(1.0625rem, 0.9rem + 0.7vw, 1.25rem)', line: '1.4', tracking: '0', weight: 500, role: 'Subline (20 px, 17 px)' },
  { name: 'body', font: 'Geist', size: '1rem', line: '1.5', tracking: '0', weight: 400, role: 'Body (16 px)' },
  { name: 'small', font: 'Geist', size: '0.875rem', line: '1.5', tracking: '0', weight: 500, role: 'Controls, nav, card sentence (14 px)' },
  { name: 'caption', font: 'Geist', size: '0.75rem', line: '1.4', tracking: '0', weight: 500, role: 'Floor: nothing is smaller (12 px)' },
  { name: 'figure', font: 'Geist Mono', size: '0.8125rem', line: '1.4', tracking: '0', weight: 500, role: 'Numbers, with tabular figures (13 px)' },
]

export const V8_MOTION: ScaleToken[] = [
  { name: 'dur-instant', value: '100ms', role: 'Hover and colour' },
  { name: 'dur-fast', value: '150ms', role: 'Control state' },
  { name: 'dur-base', value: '200ms', role: 'Menus, tab indicator' },
  { name: 'dur-zoom', value: '700ms', role: 'The inspector zoom between two levels' },
  { name: 'dur-reveal', value: '600ms', role: 'Text from grey to ink, fades' },
  { name: 'ease-out', value: 'cubic-bezier(0.22, 1, 0.36, 1)', role: 'Default' },
  { name: 'ease-expo', value: 'cubic-bezier(0.19, 1, 0.22, 1)', role: 'Reveals' },
  { name: 'ease-inout', value: 'cubic-bezier(0.4, 0, 0.2, 1)', role: 'Zoom camera' },
]

export const V8_SHADOWS: ScaleToken[] = [
  { name: 'sh-button', value: 'inset 0 1px 0 rgb(255 255 255 / 0.16), 0 1px 2px rgb(0 0 0 / 0.05)', role: 'Dark button' },
  { name: 'sh-hair', value: '0 1px 2px rgb(0 0 0 / 0.05)', role: 'White button' },
  { name: 'sh-tab', value: '0 0 0 1px rgb(15 35 75 / 0.07), 0 1px 2px rgb(15 35 75 / 0.04)', role: 'Active tab' },
  { name: 'sh-window', value: '0 0 0 0.5px rgb(0 0 0 / 0.16), 0 1px 2px rgb(0 0 0 / 0.06), 0 24px 60px -10px rgb(15 30 50 / 0.28)', role: 'App window: the only large shadow' },
]

/** Every custom property the stylesheet defines, as `--v8-<name>`. */
export function allTokenNames(): string[] {
  return [
    ...V8_COLORS.map((c) => c.name),
    ...V8_RADII.map((r) => r.name),
    ...V8_SPACING.map((s) => s.name),
    ...V8_MOTION.map((m) => m.name),
    ...V8_SHADOWS.map((s) => s.name),
  ].map((n) => `--v8-${n}`)
}
