import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { groupPaletteTokens, groupSemanticTokens, parseTokenBlocks } from './tokenNames'

const SAMPLE_CSS = `
/* --ignored-in-comment: 1 */
:root { --ink-900: #000; --space-1: 4px; }
:root,
[data-theme='field'] { --text-primary: var(--ink-900); --accent: red; color-scheme: light; }
[data-theme='command'] { --text-primary: white; --accent: blue; }
`

describe('parseTokenBlocks', () => {
  it('splits declarations by block and ignores comments', () => {
    const blocks = parseTokenBlocks(SAMPLE_CSS)
    expect(blocks.root).toEqual(['--ink-900', '--space-1'])
    expect(blocks.field).toEqual(['--text-primary', '--accent'])
    expect(blocks.command).toEqual(['--text-primary', '--accent'])
  })
})

describe('grouping', () => {
  it('groups semantic tokens by family and drops empty families', () => {
    const groups = groupSemanticTokens(parseTokenBlocks(SAMPLE_CSS))
    expect(groups.map((group) => group.names)).toEqual([['--text-primary'], ['--accent']])
  })

  it('groups palette tokens and leaves out non-colour tokens', () => {
    const groups = groupPaletteTokens(parseTokenBlocks(SAMPLE_CSS))
    expect(groups).toEqual([{ title: 'דיו', names: ['--ink-900'] }])
  })
})

describe('the real tokens.css', () => {
  const blocks = parseTokenBlocks(readFileSync('src/styles/tokens.css', 'utf8'))

  it('declares the same semantic names in Field and Command', () => {
    expect([...blocks.command].sort()).toEqual([...blocks.field].sort())
  })

  it('exposes surface, text and status groups', () => {
    const titles = groupSemanticTokens(blocks).map((group) => group.title)
    expect(titles).toEqual(expect.arrayContaining(['משטחים', 'טקסט', 'סטטוס']))
  })
})
