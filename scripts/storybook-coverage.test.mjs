import { describe, expect, it } from 'vitest'
import { findComponentsMissingStories } from './storybook-coverage.mjs'

const find = (input) =>
  findComponentsMissingStories({ componentFiles: [], storyFiles: [], exceptions: {}, ...input })

describe('findComponentsMissingStories', () => {
  it('treats a component with a sibling story as covered', () => {
    const result = find({
      componentFiles: ['src/components/ui/Button.tsx'],
      storyFiles: ['src/components/ui/Button.stories.tsx'],
    })
    expect(result.missing).toEqual([])
  })

  it('reports a component without a story', () => {
    const result = find({ componentFiles: ['src/components/ui/Button.tsx'] })
    expect(result.missing).toEqual(['src/components/ui/Button.tsx'])
  })

  it('does not accept a story from a different folder', () => {
    const result = find({
      componentFiles: ['src/components/ui/Button.tsx'],
      storyFiles: ['src/components/events/Button.stories.tsx'],
    })
    expect(result.missing).toEqual(['src/components/ui/Button.tsx'])
  })

  it('ignores hooks, tests and stories themselves', () => {
    const result = find({
      componentFiles: [
        'src/components/ui/useToast.tsx',
        'src/components/ui/Button.test.tsx',
        'src/components/ui/Button.stories.tsx',
        'src/components/ui/format.test.ts',
        'src/components/ui/helpers.ts',
      ],
    })
    expect(result.missing).toEqual([])
  })

  it('suppresses a component that has an exception with a reason', () => {
    const result = find({
      componentFiles: ['src/components/shell/AppShell.tsx'],
      exceptions: { 'src/components/shell/AppShell.tsx': 'needs the full router' },
    })
    expect(result.missing).toEqual([])
    expect(result.staleExceptions).toEqual([])
  })

  it('does not suppress when the exception has an empty reason', () => {
    const result = find({
      componentFiles: ['src/components/shell/AppShell.tsx'],
      exceptions: { 'src/components/shell/AppShell.tsx': '  ' },
    })
    expect(result.missing).toEqual(['src/components/shell/AppShell.tsx'])
  })

  it('reports an exception for a file that no longer exists as stale', () => {
    const result = find({ exceptions: { 'src/components/ui/Gone.tsx': 'old' } })
    expect(result.staleExceptions).toEqual([
      { path: 'src/components/ui/Gone.tsx', problem: 'file-missing' },
    ])
  })

  it('reports an exception for a component that now has a story as stale', () => {
    const result = find({
      componentFiles: ['src/components/ui/Button.tsx'],
      storyFiles: ['src/components/ui/Button.stories.tsx'],
      exceptions: { 'src/components/ui/Button.tsx': 'was hard' },
    })
    expect(result.staleExceptions).toEqual([
      { path: 'src/components/ui/Button.tsx', problem: 'has-story' },
    ])
  })
})
