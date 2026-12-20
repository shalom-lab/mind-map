import type { CSSProperties } from 'react'
import themeList from 'simple-mind-map-plugin-themes/themeList'

export type ThemeOption = {
  value: string
  label: string
  colors: { background: string; line: string; root: string; branch: string }
  previewBackground?: CSSProperties
  dark?: boolean
  config?: Record<string, unknown>
}

// Derive canvas and preview from the same palette.
export const curated: ThemeOption[] = [
  ['iris', '鸢尾', '#f8f8ff', '#5547c9', '#e7e5ff', '#9791df', '#363464'],
  ['lagoon', '青屿', '#f4fbf9', '#12695f', '#d5f2e9', '#75b1a7', '#204d49'],
  ['denim', '晴空', '#f5f9ff', '#2558ab', '#dfedff', '#7fa5db', '#26446b'],
  ['apricot', '杏仁', '#fffbf3', '#a45327', '#f9e6ca', '#cf9e70', '#604430'],
  ['plum', '暮樱', '#fff8fa', '#9f416c', '#f9dfeb', '#d18daf', '#67344e'],
  ['ink', '夜航', '#171e31', '#415aac', '#293959', '#728eca', '#e0eaff'],
].map(([key, label, background, root, branch, line, text]) => ({
  value: 'studio-' + key, label, dark: key === 'ink', colors: { background, root, branch, line },
  config: {
    backgroundColor: background, lineColor: line, lineWidth: 2, lineStyle: 'curve', iconSize: 18,
    generalizationLineColor: line, associativeLineColor: line, associativeLineTextColor: text,
    root: { fillColor: root, color: '#fff', fontSize: 20, borderRadius: 9, paddingX: 19, paddingY: 10 },
    second: { fillColor: branch, color: text, fontSize: 16, borderWidth: 0, borderRadius: 7,
      fontWeight: 'bold', paddingX: 14, paddingY: 7, marginX: 65, marginY: 28 },
    node: { color: text, fontSize: 14, fillColor: 'transparent', borderWidth: 0, marginX: 42, marginY: 15 },
  },
}))

export const THEMES: ThemeOption[] = [
  ...curated,
  { value: 'default', label: '默认主题', dark: false, colors: { background: '#fafafa', line: '#549688', root: '#549688', branch: '#fff' } },
  ...themeList.map((item) => ({
    value: item.value,
    label: item.value === 'brainImpairedPink' ? '柔粉' : item.name,
    dark: item.dark,
    previewBackground: item.theme?.backgroundImage && item.theme.backgroundImage !== 'none' ? {
      backgroundImage: 'url("' + item.theme.backgroundImage + '")',
      backgroundRepeat: item.theme.backgroundRepeat ?? 'no-repeat',
      backgroundPosition: item.theme.backgroundPosition ?? 'center',
      backgroundSize: item.theme.backgroundSize ?? 'cover',
    } : undefined,
    colors: {
      background: item.theme?.backgroundColor || '#fafafa',
      line: item.theme?.lineColor || '#549688',
      root: item.theme?.root?.fillColor || '#549688',
      branch: item.theme?.second?.fillColor || '#fff',
    },
  })),
]

const backgroundKeys = new Set(['backgroundColor', 'backgroundImage', 'backgroundRepeat', 'backgroundPosition', 'backgroundSize'])

export function withoutCustomBackground(config: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(config).filter(([key]) => !backgroundKeys.has(key)))
}
