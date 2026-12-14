import type { CSSProperties } from 'react'
import { FONT_FAMILIES, TYPE_STYLES } from './typeScale'
import type { TypeStyle } from './typeScale'

const rowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(180px, 240px) 1fr',
  gap: 'var(--space-4)',
  alignItems: 'baseline',
  paddingBlock: 'var(--space-3)',
  borderBlockEnd: '1px solid var(--stroke-hairline)',
  fontFamily: 'var(--font-ui)',
  color: 'var(--text-primary)',
}

const metaStyle: CSSProperties = {
  fontSize: 12,
  color: 'var(--text-secondary)',
  lineHeight: '16px',
}

const tokenNameStyle: CSSProperties = {
  fontFamily: 'var(--font-mono)',
  direction: 'ltr',
  textAlign: 'start',
  fontSize: 13,
  color: 'var(--text-primary)',
}

function describeSizes(style: TypeStyle): string {
  const desktop = `${style.size}/${style.lineHeight}`
  const mobile = style.mobileSize === style.size ? '' : ` · מובייל ${style.mobileSize}`
  return `דסקטופ ${desktop}${mobile} · משקל ${style.weight}`
}

function sampleStyle(style: TypeStyle): CSSProperties {
  return {
    fontFamily: style.fontFamily,
    fontWeight: style.weight,
    fontSize: style.size,
    lineHeight: `${style.lineHeight}px`,
    letterSpacing: style.letterSpacing,
    color: 'var(--text-primary)',
  }
}

export function TypeScaleSpecimen() {
  return (
    <div>
      {TYPE_STYLES.map((style) => (
        <div key={style.token} style={rowStyle}>
          <div>
            <div style={tokenNameStyle}>{style.token}</div>
            <div style={metaStyle}>{style.use}</div>
            <div style={metaStyle}>{describeSizes(style)}</div>
          </div>
          <div style={sampleStyle(style)}>
            {style.fontFamily === 'var(--font-mono)' ? <span dir="ltr">{style.sample}</span> : style.sample}
          </div>
        </div>
      ))}
    </div>
  )
}

export function FontFamilySpecimen() {
  return (
    <div>
      {FONT_FAMILIES.map((family) => (
        <div key={family.token} style={rowStyle}>
          <div>
            <div style={tokenNameStyle}>{family.token}</div>
            <div style={metaStyle}>{family.role}</div>
          </div>
          <div style={{ fontFamily: family.fontFamily, fontSize: 22, color: 'var(--text-primary)' }}>
            {family.isolateLtr ? <span dir="ltr">{family.sample}</span> : family.sample}
          </div>
        </div>
      ))}
    </div>
  )
}

const plateStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  paddingInline: 'var(--space-4)',
  paddingBlock: 'var(--space-2)',
  background: 'var(--plate-field)',
  color: 'var(--plate-ink)',
  border: '2px solid var(--plate-ink)',
  borderRadius: 'var(--radius-sm)',
  fontFamily: 'var(--font-mono)',
  fontWeight: 500,
  fontSize: 22,
}

// Registry data: plates and odometers are mono, digits only, isolated as LTR.
export function RegistryNumberSpecimen() {
  return (
    <div style={{ ...rowStyle, gridTemplateColumns: '1fr 1fr' }}>
      <div>
        <div style={metaStyle}>לוחית רישוי</div>
        <span dir="ltr" style={plateStyle}>12-345-67</span>
      </div>
      <div>
        <div style={metaStyle}>מד אוץ התחלה</div>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 22, fontWeight: 500 }}>142,350</span>
        <span style={{ fontFamily: 'var(--font-ui)', marginInlineStart: 'var(--space-2)' }}>ק״מ</span>
      </div>
    </div>
  )
}
