const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

const CHARACTERS = Object.fromEntries(Object.entries(ENTITIES).map(([character, entity]) => [entity, character]))

/** A text as it is written inside a page, so that nothing in it is read as code. */
export const asHtmlText = (value: string) => value.replace(/[&<>"']/g, (character) => ENTITIES[character])

/** The text that a piece of a page shows. */
export const fromHtmlText = (html: string) => html.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => CHARACTERS[entity])
