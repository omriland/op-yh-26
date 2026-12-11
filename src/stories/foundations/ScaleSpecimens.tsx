import { useState } from 'react'
import type { CSSProperties } from 'react'
import {
  durationTokens,
  easingTokens,
  radiusTokens,
  shadowTokens,
  spacingTokens,
} from './tokenCatalog'
import { useResolvedStyle } from './useResolvedStyle'

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-4)',
  paddingBlock: 'var(--space-2)',
  borderBlockEnd: '1px solid var(--stroke-hairline)',
  fontFamily: 'var(--font-ui)',
  color: 'var(--text-primary)',
}

const tokenNameStyle: CSSProperties = {
  width: 180,
  flexShrink: 0,
  fontFamily: 'var(--font-mono)',
  direction: 'ltr',
  textAlign: 'start',
  fontSize: 13,
}

const resolvedStyle: CSSProperties = {
  fontFamily: 'var(--font-mono)',
  direction: 'ltr',
  fontSize: 12,
  color: 'var(--text-secondary)',
}

function SpacingRow({ token }: { token: string }) {
  const { ref, value } = useResolvedStyle<HTMLSpanElement>('width')
  return (
    <div style={rowStyle}>
      <span style={tokenNameStyle}>{token}</span>
      <span
        ref={ref}
        style={{ width: `var(${token})`, height: 16, background: 'var(--accent-fill)', flexShrink: 0 }}
      />
      <span style={resolvedStyle}>{value}</span>
    </div>
  )
}

export function SpacingScale() {
  return (
    <div>
      {spacingTokens.map((token) => (
        <SpacingRow key={token} token={token} />
      ))}
    </div>
  )
}

function RadiusRow({ token }: { token: string }) {
  const { ref, value } = useResolvedStyle<HTMLSpanElement>('borderRadius')
  return (
    <div style={rowStyle}>
      <span style={tokenNameStyle}>{token}</span>
      <span
        ref={ref}
        style={{
          width: 64,
          height: 40,
          background: 'var(--surface-sunken)',
          border: '1px solid var(--stroke-strong)',
          borderRadius: `var(${token})`,
          flexShrink: 0,
        }}
      />
      <span style={resolvedStyle}>{value}</span>
    </div>
  )
}

export function RadiusScale() {
  return (
    <div>
      {radiusTokens.map((token) => (
        <RadiusRow key={token} token={token} />
      ))}
    </div>
  )
}

function ShadowRow({ token }: { token: string }) {
  const { ref, value } = useResolvedStyle<HTMLSpanElement>('boxShadow')
  return (
    <div style={{ ...rowStyle, paddingBlock: 'var(--space-4)' }}>
      <span style={tokenNameStyle}>{token}</span>
      <span
        ref={ref}
        style={{
          width: 96,
          height: 56,
          background: 'var(--surface-overlay)',
          border: '1px solid var(--stroke-hairline)',
          borderRadius: 'var(--radius-md)',
          boxShadow: `var(${token})`,
          flexShrink: 0,
        }}
      />
      <span style={resolvedStyle}>{value}</span>
    </div>
  )
}

const FLAT_LEVELS: Array<{ title: string; recipe: string; background: string }> = [
  { title: 'רמה 0 — שטוח', recipe: 'משטח + קו שיער', background: 'var(--surface-page)' },
  { title: 'רמה 1 — מורם', recipe: 'משטח מורם + קו שיער, בלי צל', background: 'var(--surface-raised)' },
]

export function ElevationLevels() {
  return (
    <div>
      {FLAT_LEVELS.map((level) => (
        <div key={level.title} style={{ ...rowStyle, paddingBlock: 'var(--space-4)' }}>
          <span style={{ ...tokenNameStyle, fontFamily: 'var(--font-ui)', direction: 'rtl' }}>{level.title}</span>
          <span
            style={{
              width: 96,
              height: 56,
              background: level.background,
              border: '1px solid var(--stroke-hairline)',
              borderRadius: 'var(--radius-md)',
              flexShrink: 0,
            }}
          />
          <span style={{ ...resolvedStyle, fontFamily: 'var(--font-ui)', direction: 'rtl' }}>{level.recipe}</span>
        </div>
      ))}
      {shadowTokens.map((token) => (
        <ShadowRow key={token} token={token} />
      ))}
    </div>
  )
}

function MotionRow({ token, kind }: { token: string; kind: 'duration' | 'easing' }) {
  const property = kind === 'duration' ? 'transitionDuration' : 'transitionTimingFunction'
  const { ref, value } = useResolvedStyle<HTMLSpanElement>(property)
  const probeStyle: CSSProperties =
    kind === 'duration' ? { transitionDuration: `var(${token})` } : { transitionTimingFunction: `var(${token})` }
  return (
    <div style={rowStyle}>
      <span style={tokenNameStyle}>{token}</span>
      <span ref={ref} style={probeStyle} />
      <span style={resolvedStyle}>{value}</span>
    </div>
  )
}

export function MotionTokenList() {
  return (
    <div>
      {durationTokens.map((token) => (
        <MotionRow key={token} token={token} kind="duration" />
      ))}
      {easingTokens.map((token) => (
        <MotionRow key={token} token={token} kind="easing" />
      ))}
    </div>
  )
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Slides a chip with the chosen duration and easing; honours reduced motion.
export function MotionDemo() {
  const [moved, setMoved] = useState(false)
  const reduced = prefersReducedMotion()
  return (
    <div style={{ fontFamily: 'var(--font-ui)', color: 'var(--text-primary)' }}>
      <button
        type="button"
        onClick={() => setMoved((previous) => !previous)}
        style={{
          padding: 'var(--space-2) var(--space-5)',
          background: 'var(--accent-fill)',
          color: 'var(--text-on-accent)',
          border: 'none',
          borderRadius: 'var(--radius-sm)',
          fontFamily: 'var(--font-ui)',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        הפעלת תנועה
      </button>
      <div style={{ marginBlockStart: 'var(--space-4)', maxWidth: 360 }}>
        {durationTokens.map((token) => (
          <div key={token} style={{ ...rowStyle, gap: 'var(--space-3)' }}>
            <span style={{ ...tokenNameStyle, width: 130 }}>{token}</span>
            <div style={{ flex: 1, position: 'relative', height: 24 }}>
              <span
                style={{
                  position: 'absolute',
                  insetBlockStart: 0,
                  insetInlineStart: moved ? 'calc(100% - 24px)' : 0,
                  width: 24,
                  height: 24,
                  background: 'var(--accent-fill)',
                  borderRadius: 'var(--radius-sm)',
                  transition: reduced
                    ? 'none'
                    : `inset-inline-start var(${token}) var(--ease-standard)`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
