import type { ReactNode } from 'react'

// MDX docs pages sit outside the story decorators, so each page sets the
// document direction, language and Field theme itself.
export function FoundationsPage({ children }: { children: ReactNode }) {
  return (
    <div
      dir="rtl"
      lang="he"
      data-theme="field"
      style={{
        background: 'var(--surface-page)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-ui)',
        padding: 'var(--space-6)',
        borderRadius: 'var(--radius-md)',
      }}
    >
      {children}
    </div>
  )
}
