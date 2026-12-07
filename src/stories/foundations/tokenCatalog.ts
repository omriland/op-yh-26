import tokensCss from '../../styles/tokens.css?raw'
import { groupPaletteTokens, groupSemanticTokens, parseTokenBlocks } from './tokenNames'

const blocks = parseTokenBlocks(tokensCss)

export const semanticTokenGroups = groupSemanticTokens(blocks)
export const paletteTokenGroups = groupPaletteTokens(blocks)
export const spacingTokens = blocks.root.filter((name) => name.startsWith('--space-'))
export const radiusTokens = blocks.root.filter((name) => name.startsWith('--radius-'))
export const durationTokens = blocks.root.filter((name) => name.startsWith('--duration-'))
export const easingTokens = blocks.root.filter((name) => name.startsWith('--ease-'))
export const shadowTokens = blocks.root.filter((name) => name.startsWith('--shadow-'))
