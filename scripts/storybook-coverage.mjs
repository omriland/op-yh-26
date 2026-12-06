#!/usr/bin/env node
/**
 * Story-coverage check: every PascalCase .tsx component under src/components
 * needs a sibling <Name>.stories.tsx, or an entry in the exceptions map
 * (repo-relative path -> reason).
 *
 * Run:  node scripts/storybook-coverage.mjs
 */

import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const COMPONENT_FILE = /^[A-Z][A-Za-z0-9]*\.tsx$/

function isComponentFile(filePath) {
  return COMPONENT_FILE.test(path.posix.basename(filePath))
}

function storyPathFor(componentPath) {
  return componentPath.replace(/\.tsx$/, '.stories.tsx')
}

export function findComponentsMissingStories({ componentFiles, storyFiles, exceptions }) {
  const components = componentFiles.filter(isComponentFile)
  const stories = new Set(storyFiles)
  const hasStory = (componentPath) => stories.has(storyPathFor(componentPath))
  const hasReason = (componentPath) => Boolean(exceptions[componentPath]?.trim())

  const missing = components.filter(
    (componentPath) => !hasStory(componentPath) && !hasReason(componentPath),
  )

  const staleExceptions = Object.keys(exceptions).flatMap((exceptionPath) => {
    if (!components.includes(exceptionPath)) {
      return [{ path: exceptionPath, problem: 'file-missing' }]
    }
    if (hasStory(exceptionPath)) {
      return [{ path: exceptionPath, problem: 'has-story' }]
    }
    return []
  })

  return { missing, staleExceptions }
}

function listFilesRecursively(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.posix.join(directory, entry.name)
    return entry.isDirectory() ? listFilesRecursively(fullPath) : [fullPath]
  })
}

function runCli() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  process.chdir(repoRoot)
  const allFiles = listFilesRecursively('src/components')
  const result = findComponentsMissingStories({
    componentFiles: allFiles.filter((file) => file.endsWith('.tsx') && !file.endsWith('.stories.tsx')),
    storyFiles: allFiles.filter((file) => file.endsWith('.stories.tsx')),
    exceptions: {},
  })

  if (result.missing.length === 0) {
    console.log('Every component has a story.')
    return 0
  }
  console.log(`${result.missing.length} components have no story yet:`)
  result.missing.forEach((file) => console.log(`  ${file}`))
  return 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli()
}
