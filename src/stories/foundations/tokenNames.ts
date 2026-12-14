export interface TokenBlocks {
  root: string[]
  field: string[]
  command: string[]
}

export interface TokenGroup {
  title: string
  names: string[]
}

const SEMANTIC_GROUPS: Array<{ title: string; prefix: string }> = [
  { title: 'משטחים', prefix: '--surface-' },
  { title: 'טקסט', prefix: '--text-' },
  { title: 'הדגשה', prefix: '--accent' },
  { title: 'קווים', prefix: '--stroke-' },
  { title: 'סטטוס', prefix: '--status-' },
  { title: 'העשרת זהב', prefix: '--enrichment-' },
]

const PALETTE_GROUPS: Array<{ title: string; prefix: string }> = [
  { title: 'דיו', prefix: '--ink-' },
  { title: 'כחול ים (מפקדה)', prefix: '--navy-' },
  { title: 'נייר', prefix: '--paper-' },
  { title: 'כחול רשומה', prefix: '--blue-' },
  { title: 'ירוק', prefix: '--green-' },
  { title: 'אדום', prefix: '--red-' },
  { title: 'ענבר', prefix: '--amber-' },
  { title: 'לוחית רישוי', prefix: '--plate-' },
  { title: 'עמוד קילומטר', prefix: '--km-post-' },
]

function declaredNames(blockBody: string): string[] {
  return [...blockBody.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1])
}

function unique(names: string[]): string[] {
  return [...new Set(names)]
}

export function parseTokenBlocks(css: string): TokenBlocks {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks: TokenBlocks = { root: [], field: [], command: [] }
  for (const [, selector, body] of withoutComments.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const names = declaredNames(body)
    if (selector.includes("[data-theme='field']")) blocks.field.push(...names)
    else if (selector.includes("[data-theme='command']")) blocks.command.push(...names)
    else if (selector.trim() === ':root') blocks.root.push(...names)
  }
  return {
    root: unique(blocks.root),
    field: unique(blocks.field),
    command: unique(blocks.command),
  }
}

function groupByPrefix(
  names: string[],
  groups: Array<{ title: string; prefix: string }>,
): TokenGroup[] {
  return groups
    .map(({ title, prefix }) => ({ title, names: names.filter((name) => name.startsWith(prefix)) }))
    .filter((group) => group.names.length > 0)
}

export function groupSemanticTokens(blocks: TokenBlocks): TokenGroup[] {
  return groupByPrefix(blocks.field, SEMANTIC_GROUPS)
}

export function groupPaletteTokens(blocks: TokenBlocks): TokenGroup[] {
  return groupByPrefix(blocks.root, PALETTE_GROUPS)
}
