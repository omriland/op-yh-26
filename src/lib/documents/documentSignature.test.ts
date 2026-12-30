import { describe, expect, it } from 'vitest'
import {
  documentStoragePath,
  isValidTypedSignature,
  signatureStoragePath,
} from './documentSignature'

const SIGNATURE_ID = '6f1c2a4e-9b7d-4c3a-8e21-0d5f7a9b1c2e'
const DOCUMENT_ID = 'b2d84c10-3a5e-4f96-a7c1-9e0f6b2d4a83'

describe('signatureStoragePath', () => {
  it("names the drawn signature file by the signature's own id", () => {
    expect(signatureStoragePath(SIGNATURE_ID)).toBe(`${SIGNATURE_ID}.png`)
  })
})

describe('documentStoragePath', () => {
  it("names the PDF file by the document's id", () => {
    expect(documentStoragePath(DOCUMENT_ID)).toBe(`${DOCUMENT_ID}.pdf`)
  })
})

describe('isValidTypedSignature', () => {
  it('accepts a typed name', () => {
    expect(isValidTypedSignature('ישראל ישראלי')).toBe(true)
  })

  it('rejects an empty name', () => {
    expect(isValidTypedSignature('')).toBe(false)
  })

  it('rejects a name made only of whitespace', () => {
    expect(isValidTypedSignature(' \t\n ')).toBe(false)
  })
})
