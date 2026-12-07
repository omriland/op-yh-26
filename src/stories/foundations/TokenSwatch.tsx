import type { CSSProperties } from 'react'
import { paletteTokenGroups, semanticTokenGroups } from './tokenCatalog'
import { useResolvedStyle } from './useResolvedStyle'

type ThemeName = 'field' | 'command'

const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontFamily: 'var(--font-ui)',
}

const nameCellStyle: CSSProperties = {
  padding: 'var(--space-2) var(--space-3)',
  fontFamily: 'var(--font-mono)',
  fontSize: 13,
  direction: 'ltr',
  textAlign: 'start',
  color: 'var(--text-primary)',
}

const themedCellStyle: CSSProperties = {
  padding: 'var(--space-2) var(--space-3)',
  background: 'var(--surface-page)',
  color: 'var(--text-primary)',
  borderBlockEnd: '1px solid var(--stroke-hairline)',
}

const swatchRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-3)',
}

const swatchBoxStyle: CSSProperties = {
  width: 40,
  height: 28,
  borderRadius: 'var(--radius-sm)',
  border: '1px solid var(--stroke-strong)',
  flexShrink: 0,
}

const resolvedValueStyle: CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 12,
  direction: 'ltr',
  color: 'var(--text-secondary)',
}

interface TokenSwatchProps {
  token: string
}

// One colour chip plus its resolved value, in whatever theme wraps it.
export function TokenSwatch({ token }: TokenSwatchProps) {
  const { ref, value } = useResolvedStyle<HTMLSpanElement>('backgroundColor')
  return (
    <span style={swatchRowStyle}>
      <span ref={ref} style={{ ...swatchBoxStyle, background: `var(${token})` }} />
      <span style={resolvedValueStyle}>{value}</span>
    </span>
  )
}

interface ThemedTokenCellProps {
  theme: ThemeName
  token: string
}

function ThemedTokenCell({ theme, token }: ThemedTokenCellProps) {
  return (
    <td data-theme={theme} style={themedCellStyle}>
      <TokenSwatch token={token} />
    </td>
  )
}

function TableHeader() {
  const headerStyle: CSSProperties = {
    padding: 'var(--space-2) var(--space-3)',
    textAlign: 'start',
    fontSize: 13,
    fontWeight: 500,
    color: 'var(--text-secondary)',
    borderBlockEnd: '1px solid var(--stroke-strong)',
  }
  return (
    <thead>
      <tr>
        <th style={headerStyle}>טוקן</th>
        <th style={headerStyle}>שטח (Field)</th>
        <th style={headerStyle}>מפקדה (Command)</th>
      </tr>
    </thead>
  )
}

const groupTitleStyle: CSSProperties = {
  fontFamily: 'var(--font-ui)',
  fontSize: 17,
  fontWeight: 600,
  color: 'var(--text-primary)',
  marginBlock: 'var(--space-6) var(--space-2)',
}

// Every semantic token, side by side in both themes.
export function SemanticColorTable() {
  return (
    <div>
      {semanticTokenGroups.map((group) => (
        <section key={group.title}>
          <h3 style={groupTitleStyle}>{group.title}</h3>
          <table style={tableStyle}>
            <TableHeader />
            <tbody>
              {group.names.map((token) => (
                <tr key={token}>
                  <td style={nameCellStyle}>{token}</td>
                  <ThemedTokenCell theme="field" token={token} />
                  <ThemedTokenCell theme="command" token={token} />
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  )
}

// The raw palette is the same in both themes; components never use it directly.
export function PaletteTable() {
  return (
    <div>
      {paletteTokenGroups.map((group) => (
        <section key={group.title}>
          <h3 style={groupTitleStyle}>{group.title}</h3>
          <table style={tableStyle}>
            <tbody>
              {group.names.map((token) => (
                <tr key={token}>
                  <td style={nameCellStyle}>{token}</td>
                  <td style={{ padding: 'var(--space-2) var(--space-3)' }}>
                    <TokenSwatch token={token} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  )
}
