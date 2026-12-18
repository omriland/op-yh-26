import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../..')
const fontsCss = readFileSync(resolve(root, 'src/styles/fonts.css'), 'utf8')
const tokensCss = readFileSync(resolve(root, 'src/styles/tokens.css'), 'utf8')

function fontFaceBlock(family: string): string | undefined {
  const blocks = fontsCss.match(/@font-face\s*{[^}]*}/g) ?? []
  return blocks.find((block) => block.includes(`font-family: '${family}'`))
}

function tokenValue(name: string): string {
  const match = tokensCss.match(new RegExp(`${name}:\\s*([^;]+);`))
  return match ? match[1].replace(/\s+/g, ' ').trim() : ''
}

describe('digit font', () => {
  it('declares Yahpaz Digits for the digits 0-9 only', () => {
    const block = fontFaceBlock('Yahpaz Digits')
    expect(block).toBeDefined()
    expect(block).toMatch(/unicode-range:\s*U\+0030-0039\s*;/i)
  })

  it('points to an existing JetBrains Mono woff2 file', () => {
    const block = fontFaceBlock('Yahpaz Digits') ?? ''
    const url = block.match(/url\('(\/fonts\/[^']+)'\)/)?.[1]
    expect(url).toBeDefined()
    const file = resolve(root, 'public', (url ?? '').slice(1))
    expect(existsSync(file)).toBe(true)
    expect(readFileSync(file).subarray(0, 4).toString('latin1')).toBe('wOF2')
  })

  it.each(['--font-ui', '--font-display', '--font-mono'])('%s starts with Yahpaz Digits', (name) => {
    expect(tokenValue(name).startsWith("'Yahpaz Digits',")).toBe(true)
  })

  it('keeps the brand logo font free of the digit face', () => {
    expect(tokenValue('--font-brand')).not.toContain('Yahpaz Digits')
  })
})
