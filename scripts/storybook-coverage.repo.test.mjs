import { describe, expect, it } from 'vitest'
import {
  findComponentsMissingStories,
  listComponentAndStoryFiles,
  loadExceptions,
} from './storybook-coverage.mjs'

const exceptions = loadExceptions()
const result = findComponentsMissingStories({ ...listComponentAndStoryFiles(), exceptions })

describe('storybook coverage of src/components', () => {
  it('gives every component a story or a listed exception', () => {
    expect(
      result.missing,
      `These components have no story. Add a .stories.tsx next to each, or list it with a reason in scripts/storybook-coverage-exceptions.json:\n${result.missing.join('\n')}`,
    ).toEqual([])
  })

  it('has no stale exceptions', () => {
    const lines = result.staleExceptions.map(({ path, problem }) =>
      problem === 'has-story'
        ? `${path} now has a story, so remove it from the exceptions file`
        : `${path} no longer exists, so remove it from the exceptions file`,
    )
    expect(lines, lines.join('\n')).toEqual([])
  })

  it('gives every exception a written reason', () => {
    const withoutReason = Object.keys(exceptions).filter((file) => !exceptions[file]?.trim())
    expect(withoutReason, `Exceptions without a reason:\n${withoutReason.join('\n')}`).toEqual([])
  })
})
