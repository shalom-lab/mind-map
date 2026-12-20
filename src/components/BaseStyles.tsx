import { withoutCustomBackground } from '../mindmap/themes'
import { ColorField, RangeField } from './StyleControls'
import { useState } from 'react'
import { usePreference } from '../preferences'

function pattern(kind: '点阵' | '方格') {
  const mark = kind === '点阵' ? '<circle cx="2" cy="2" r="1" fill="#8490a6" opacity=".38"/>'
    : '<path d="M20 0H0V20" stroke="#8490a6" opacity=".35" fill="none"/>'
  return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20">' + mark + '</svg>')
}
import type { MindMapInstance } from 'simple-mind-map'

export function BaseStyles({ api, onChange }: { api: MindMapInstance; onChange: () => void }) {
  const [values,setValues] = useState(() => ({ ...api.getThemeConfig() }))
  const [custom, saveCustom] = usePreference<Record<string, unknown> | null>('customStyle', null)
  function apply(config: Record<string, unknown>) {
    api.setThemeConfig(config)
    setValues({ ...api.getThemeConfig() })
    onChange()
  }
  function change(key: string, value: string | number) {
    api.setThemeConfig({ ...api.getCustomThemeConfig(), [key]: value })
    setValues({ ...values, [key]: value })
    onChange()
  }
  const range = (key: string, label: string, min: number, max: number) =>
    <RangeField label={label} value={Number(values[key] ?? min)} min={min} max={max} onChange={v => change(key,v)} />
  return <div className="style-inspector">
    <section className="property-section"><h3>画布与连线</h3>
    <div className="switch-row">{(['纯色', '点阵', '方格'] as const).map(name => {
      const backgroundImage = name === '纯色' ? 'none' : pattern(name)
      return <button key={name} aria-pressed={values.backgroundImage === backgroundImage} onClick={() => apply({
        ...api.getCustomThemeConfig(), backgroundImage, backgroundRepeat: 'repeat', backgroundSize: '20px 20px',
      })}>{name}</button>
    })}</div>
    <ColorField label="画布背景" value={String(values.backgroundColor ?? '#ffffff')} onChange={v => change('backgroundColor',v)} />
    {Object.keys(withoutCustomBackground(api.getCustomThemeConfig())).length !== Object.keys(api.getCustomThemeConfig()).length &&
      <button className="reset-node-style" type="button" onClick={() => {
        api.setThemeConfig(withoutCustomBackground(api.getCustomThemeConfig()))
        setValues({ ...api.getThemeConfig() })
        onChange()
      }}>恢复主题背景</button>}
    <ColorField label="连线颜色" value={String(values.lineColor ?? '#549688')} onChange={v => change('lineColor',v)} />
    <label className="property-row">连线风格<select value={String(values.lineStyle)} onChange={e => change('lineStyle',e.target.value)}>
      <option value="straight">折线</option><option value="curve">曲线</option><option value="direct">直连</option>
    </select></label>
    {range('lineWidth','连线宽度',1,12)}{range('lineRadius','连线圆角',0,32)}
    </section><section className="property-section"><h3>节点尺寸</h3>
    {range('paddingX','节点水平内边距',0,48)}{range('paddingY','节点垂直内边距',0,32)}
    {range('iconSize','图标大小',8,48)}{range('imgMaxWidth','图片最大宽度',40,800)}
    </section>
    <section className="property-section"><h3>我的样式</h3>
      <div className="inline-actions">
        <button onClick={() => saveCustom(api.getCustomThemeConfig())}>{custom ? '更新本机样式' : '保存到本机'}</button>
        {custom && <button onClick={() => apply(custom)}>应用样式</button>}
      </div>
    </section>
  </div>
}
