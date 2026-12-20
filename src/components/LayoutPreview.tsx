import type { LayoutValue } from '../mindmap/layouts'
import type { ThemeOption } from '../mindmap/themes'

type Point = [number, number]
type Diagram = { root: Point; branches: Point[]; lines: string }

function diagram(id: LayoutValue): Diagram {
  if (id === 'mindMap') return {
    root: [60, 33], branches: [[19, 16], [19, 50], [101, 16], [101, 50]],
    lines: 'M60 33 C36 33 48 16 19 16 M60 33 C36 33 48 50 19 50 M60 33 C84 33 72 16 101 16 M60 33 C84 33 72 50 101 50',
  }
  if (id === 'organizationStructure') return {
    root: [60, 14], branches: [[20, 50], [60, 50], [100, 50]],
    lines: 'M60 14V50 M20 50V36Q20 32 24 32H96Q100 32 100 36V50',
  }
  if (id === 'catalogOrganization') return {
    root: [35, 12], branches: [[58, 32], [58, 52], [91, 32], [91, 52]],
    lines: 'M35 12V48Q35 52 39 52H91 M35 32H91',
  }
  if (id.startsWith('vertical')) {
    const first = id.endsWith('3') ? 84 : 36
    const last = id === 'verticalTimeline' ? 84 : first
    return { root: [60, 10], branches: [[first, 30], [last, 51]],
      lines: `M60 10V57 M60 30H${first} M60 51H${last}` }
  }
  if (id.startsWith('timeline')) {
    const y = id === 'timeline' ? 50 : 14
    return { root: [19, 31], branches: [[54, 50], [92, y]],
      lines: `M19 31H108 M54 31V50 M92 31V${y}` }
  }
  if (/fishbone/i.test(id)) return {
    root: [20, 33], branches: [[44, 13], [83, 13], [id.endsWith('2') ? 58 : 44, 53], [83, 53]],
    lines: `M20 33H111 M44 13L57 33L${id.endsWith('2') ? 58 : 44} 53 M83 13L96 33L83 53`,
  }
  return { root: [23, 33], branches: [[88, 13], [88, 33], [88, 53]],
    lines: 'M23 33H88 M55 33V19Q55 13 61 13H88 M55 33V47Q55 53 61 53H88' }
}

export function LayoutPreview({ id, theme }: { id: LayoutValue; theme?: ThemeOption }) {
  const { root, branches, lines } = diagram(id)
  const mirror = id === 'logicalStructureLeft' || id.startsWith('rightFishbone')
  const colors = theme?.colors ?? { root: '#6658d8', line: '#9c99cf', branch: '#e9e8fc', background: 'var(--bg-soft)' }
  return <svg viewBox="0 0 120 66" aria-hidden="true" style={{ backgroundColor: colors.background, ...theme?.previewBackground }}>
    <g transform={mirror ? 'translate(120 0) scale(-1 1)' : undefined}>
      <path d={lines} fill="none" stroke={colors.line} strokeWidth="1.7" strokeLinecap="round" />
      {branches.map(([x, y]) => <g key={x + '-' + y}>
        <rect x={x-11} y={y-5} width="22" height="10" rx="3" stroke={colors.line} fill={colors.branch} />
        <path d={`M${x-6} ${y}h12`} stroke={colors.line} strokeWidth="1.5" strokeLinecap="round"/>
      </g>)}
      <rect x={root[0]-15} y={root[1]-7} width="30" height="14" rx="4" fill={colors.root} />
      <path d={`M${root[0]-8} ${root[1]}h16`} stroke="white" strokeWidth="2" strokeLinecap="round" opacity=".84" />
    </g>
  </svg>
}
