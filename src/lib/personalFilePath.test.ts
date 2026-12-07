import { describe, expect, it } from 'vitest'
import { parsePersonalFilePath, personalFilePath } from './personalFilePath'

const SUBJECT_ID = '3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c'

describe('parsePersonalFilePath', () => {
  it('reads the subject id from /personal-file/<uuid>', () => {
    expect(parsePersonalFilePath(`/personal-file/${SUBJECT_ID}`)).toEqual({ subjectId: SUBJECT_ID })
  })

  it('accepts a trailing slash', () => {
    expect(parsePersonalFilePath(`/personal-file/${SUBJECT_ID}/`)).toEqual({
      subjectId: SUBJECT_ID,
    })
  })

  it('returns null without an id or with extra segments', () => {
    expect(parsePersonalFilePath('/personal-file')).toBeNull()
    expect(parsePersonalFilePath('/personal-file/a/b')).toBeNull()
  })

  it('returns null for other paths', () => {
    expect(parsePersonalFilePath('/events')).toBeNull()
  })
})

describe('personalFilePath', () => {
  it('builds the href', () => {
    expect(personalFilePath(SUBJECT_ID)).toBe(`/personal-file/${SUBJECT_ID}`)
  })

  it('encodes the id and parses back to it', () => {
    const odd = 'a b/c'
    const path = personalFilePath(odd)
    expect(path).toBe('/personal-file/a%20b%2Fc')
    expect(parsePersonalFilePath(path)).toEqual({ subjectId: odd })
  })
})
