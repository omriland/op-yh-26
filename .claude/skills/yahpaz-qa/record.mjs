#!/usr/bin/env node
/**
 * Records one video per QA flow: the task folder's app, against the private copy
 * (test-copy.mjs), in the installed Chrome, signed in through the real login screen.
 *
 *   node .claude/skills/yahpaz-qa/record.mjs run [flowId ...]
 *   node .claude/skills/yahpaz-qa/record.mjs confirm <flowId> --seen "<what was seen>"
 *   node .claude/skills/yahpaz-qa/record.mjs confirm <flowId> --reject "<what is wrong>"
 *   node .claude/skills/yahpaz-qa/record.mjs forget <flowId>
 *   node .claude/skills/yahpaz-qa/record.mjs page
 *   node .claude/skills/yahpaz-qa/record.mjs status
 *
 * Every command takes --task-folder <path> (default: the current folder's checkout).
 * A checkout with a detached HEAD gets the slug detached-<folder name>, so a
 * throwaway copy can never write over a task's videos.
 * `run` exits 0 when every flow was recorded, 1 when a flow failed, 2 when it could
 * not record at all.
 *
 * Files, in ~/.local/state/yahpaz-harness/qa/<slug>/ (never in git):
 *   flows/<any>.mjs    the flow scripts, written by the agent
 *   videos/<id>.mp4    H.264; renamed to <id>.rejected.mp4 by --reject
 *   frames/<id>/       01.jpg ... in time order, the last one is the end state; they
 *                      include every screen that stayed 1.5 seconds or more;
 *                      a failed flow has only failure.jpg
 *   publish/           index.html and the passed videos, made by `page`
 *
 * A flow module (it cannot import packages; `page` is a Playwright page):
 *   export const id = 'Q1'                  // letters, digits, - and _
 *   export const title = '...'
 *   export const user = 'shift_lead'        // a role from TEST_USERS
 *   export const device = 'computer'        // or 'phone'
 *   export const startsFrom = '...'
 *   export const steps = ['...', '...']
 *   export const expected = '...'
 *   export const notShown = '...'           // what the video does not prove
 *   export const expectedErrors = [{ status: 400, urlIncludes: '/rest/v1/x' }]  // optional
 *   export async function play(page) {}     // starts signed in, on the user's landing screen
 *   export async function check(page) {}    // throws or returns false unless the end state is visible
 * The copy is rebuilt once per run, so a flow sees what earlier flows of that run saved.
 *
 * The QA record is the file `git rev-parse --git-path yahpaz-qa.json` in the task folder:
 *   {
 *     "<branch>": {
 *       "sha": "<commit of the latest run>",
 *       "time": "<ISO time of the latest change>",
 *       "flows": {
 *         "<flowId>": {
 *           "title": "", "user": "<role>",
 *           "status": "recorded" | "passed" | "rejected" | "failed",
 *           "reason": "<why rejected or failed, else empty>",
 *           "video": "<absolute path, empty when failed>",
 *           "videoSha256": "<hash of that file, empty when failed>",
 *           "sha": "<commit this flow was recorded on>", "time": "",
 *           "seen": "<the checker's words, when passed>",
 *           "userName": "", "device": "", "startsFrom": "", "steps": [], "expected": "",
 *           "notShown": "", "frames": "<folder>",
 *           "network": { "reached": ["host:port"], "blocked": ["host"] }
 *         }
 *       }
 *     }
 *   }
 * Videos are kept per task and flow id, records per branch. So `confirm` and `page`
 * refuse a video that is missing or differs from its "videoSha256": another branch
 * of the folder recorded over it.
 * Only `confirm --seen` makes a flow "passed". A run replaces the entries of the flows
 * it records and keeps the others, so a reader must compare each flow's own "sha".
 * A run of every flow also drops the entries that no longer have a flow file. `forget`
 * drops one entry of this branch and leaves the files, which another branch may use.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs, promisify, stripVTControlCharacters } from 'node:util'
import { chromium } from 'playwright-core'
import { assertLocalUrl, readCopy, rebuild, TEST_USERS, withCopyLock } from './test-copy.mjs'

const QA_HOME = join(homedir(), '.local/state/yahpaz-harness/qa')
const PRIVATE_COPY_LABEL = 'Private test copy, made-up data'
const FLOW_LIMIT_MS = 120_000
const ACTION_LIMIT_MS = 20_000
const ACTION_DELAY_MS = 450
const END_HOLD_MS = 2000
const VIDEO_LIMIT_BYTES = 30 * 1024 * 1024
const MIN_FRAMES = 6
const FRAME_GAP_MS = 1500
const DEVICES = {
  computer: { viewport: { width: 1440, height: 900 }, video: { width: 1440, height: 900 } },
  phone: {
    viewport: { width: 390, height: 844 },
    video: { width: 780, height: 1688 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
}
/** Chrome itself can resolve no outside name, whatever a page or the browser asks for. */
const CHROME_ARGS = [
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost',
  '--no-proxy-server',
]

function log(message) {
  console.log(`[record] ${message}`)
}

async function output(command, args, cwd) {
  const { stdout } = await promisify(execFile)(command, args, { cwd, maxBuffer: 16 * 1024 * 1024 })
  return stdout.trim()
}

// Task folder and QA record -------------------------------------------------------

async function openTask(folderOption) {
  const folder = await output('git', ['rev-parse', '--show-toplevel'], resolve(folderOption ?? '.'))
  const git = (...args) => output('git', args, folder)
  const branch = await git('rev-parse', '--abbrev-ref', 'HEAD')
  const mainFolder = dirname(resolve(folder, await git('rev-parse', '--git-common-dir')))
  const folderSlug = basename(folder).replace(`${basename(mainFolder)}-`, '')
  const slug = branch === 'HEAD' ? `detached-${folderSlug}` : folderSlug
  const qaDir = join(QA_HOME, slug)
  return {
    folder,
    branch,
    slug,
    sha: await git('rev-parse', 'HEAD'),
    recordFile: resolve(folder, await git('rev-parse', '--git-path', 'yahpaz-qa.json')),
    flowsDir: join(qaDir, 'flows'),
    videosDir: join(qaDir, 'videos'),
    framesDir: join(qaDir, 'frames'),
    publishDir: join(qaDir, 'publish'),
  }
}

async function assertCommitted(task) {
  const changes = await output('git', ['status', '--porcelain'], task.folder)
  if (changes) throw new Error(`Refusing: commit first, so each video belongs to one commit.\n${changes}`)
}

function readRecord(task) {
  return existsSync(task.recordFile) ? JSON.parse(readFileSync(task.recordFile, 'utf8')) : {}
}

function branchEntry(task) {
  return readRecord(task)[task.branch] ?? { sha: task.sha, time: '', flows: {} }
}

function saveBranchEntry(task, entry) {
  const record = readRecord(task)
  record[task.branch] = { ...entry, time: new Date().toISOString() }
  writeFileSync(`${task.recordFile}.tmp`, `${JSON.stringify(record, null, 2)}\n`)
  renameSync(`${task.recordFile}.tmp`, task.recordFile)
}

function saveFlowResult(task, flowId, result, runSha) {
  const entry = branchEntry(task)
  entry.sha = runSha ?? entry.sha
  entry.flows[flowId] = result
  saveBranchEntry(task, entry)
}

/** A flow that was removed or renamed must not stay behind as failed or passed. */
function dropRemovedFlows(task, flows) {
  const entry = branchEntry(task)
  const kept = flows.map((flow) => [flow.id, entry.flows[flow.id]]).filter(([, result]) => result)
  saveBranchEntry(task, { ...entry, flows: Object.fromEntries(kept) })
}

// Flow files -------------------------------------------------------------------------

function assertValidFlow(flow, file) {
  const texts = ['title', 'startsFrom', 'expected', 'notShown']
  const problems = texts.filter((field) => typeof flow[field] !== 'string' || !flow[field])
  if (!/^[A-Za-z0-9_-]+$/.test(flow.id ?? '')) problems.push('id')
  if (!TEST_USERS.some((user) => user.role === flow.user)) problems.push('user')
  if (!Object.hasOwn(DEVICES, flow.device)) problems.push('device')
  if (!Array.isArray(flow.steps) || !flow.steps.length) problems.push('steps')
  if (typeof flow.play !== 'function') problems.push('play')
  if (typeof flow.check !== 'function') problems.push('check')
  if (problems.length) throw new Error(`${file}: missing or wrong: ${problems.join(', ')}`)
}

async function loadFlows(task, wantedIds) {
  const files = existsSync(task.flowsDir) ? readdirSync(task.flowsDir).filter((name) => name.endsWith('.mjs')) : []
  const flows = []
  for (const name of files.sort()) {
    const file = join(task.flowsDir, name)
    const flow = await import(pathToFileURL(file))
    assertValidFlow(flow, file)
    flows.push(flow)
  }
  const ids = flows.map((flow) => flow.id)
  const unknown = wantedIds.filter((id) => !ids.includes(id))
  if (unknown.length) throw new Error(`No flow ${unknown.join(', ')} in ${task.flowsDir}`)
  if (new Set(ids).size !== ids.length) throw new Error(`Two flows share an id in ${task.flowsDir}`)
  if (!flows.length) throw new Error(`No flow files in ${task.flowsDir}`)
  return wantedIds.length ? flows.filter((flow) => wantedIds.includes(flow.id)) : flows
}

// The task's app ----------------------------------------------------------------------

/** Vite gets the copy's addresses from the environment, and an empty envDir so it reads no .env file. */
async function serveApp(task, copy) {
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('VITE_')) delete process.env[name]
  }
  process.env.VITE_SUPABASE_URL = assertLocalUrl(copy.apiUrl)
  process.env.VITE_SUPABASE_ANON_KEY = copy.anonKey
  process.chdir(task.folder)
  const emptyEnvDir = join(QA_HOME, task.slug, 'empty-env')
  mkdirSync(emptyEnvDir, { recursive: true })
  const { createServer } = await import(pathToFileURL(join(task.folder, 'node_modules/vite/dist/node/index.js')))
  const server = await createServer({
    root: task.folder,
    configFile: join(task.folder, 'vite.config.ts'),
    envDir: emptyEnvDir,
    server: { port: copy.appPort, strictPort: true, host: '127.0.0.1', forwardConsole: false },
    logLevel: 'warn',
  })
  await server.listen()
  return server
}

// Browser -----------------------------------------------------------------------------

function isLocal(url) {
  const { protocol, hostname } = new URL(url)
  return protocol === 'data:' || protocol === 'blob:' || hostname === '127.0.0.1' || hostname === 'localhost'
}

/** A dot where the pointer is and a ring where it presses, so a viewer can follow. */
function showPointer() {
  const mark = (x, y, size, style) => {
    const element = document.createElement('div')
    element.style.cssText = `position:fixed;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;`
      + `height:${size}px;border-radius:50%;pointer-events:none;z-index:2147483647;${style}`
    document.documentElement.append(element)
    return element
  }
  let dot
  addEventListener('pointermove', (event) => {
    dot?.remove()
    dot = mark(event.clientX, event.clientY, 16, 'background:rgba(255,80,0,.75);border:2px solid #fff')
  }, true)
  addEventListener('pointerdown', (event) => {
    const ring = mark(event.clientX, event.clientY, 52, 'border:5px solid rgb(255,80,0)')
    ring.animate([{ transform: 'scale(.4)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }], 900)
    setTimeout(() => ring.remove(), 900)
  }, true)
}

/** Blocks everything outside this Mac and notes what went wrong while the flow ran. */
async function watchContext(context, apiUrl, expectedErrors) {
  const seen = { reached: new Set(), blocked: new Set(), problems: new Set() }
  const isExpected = (response) => expectedErrors.some(
    (error) => error.status === response.status() && response.url().includes(error.urlIncludes),
  )
  const isApi = (url) => new URL(url).origin === new URL(apiUrl).origin
  await context.route((url) => !isLocal(url), (route) => {
    seen.blocked.add(new URL(route.request().url()).host)
    return route.abort()
  })
  await context.routeWebSocket((url) => !isLocal(url), (socket) => {
    seen.blocked.add(new URL(socket.url()).host)
    socket.close()
  })
  context.on('requestfinished', (request) => {
    const { host } = new URL(request.url())
    seen.reached.add(host)
    if (!isLocal(request.url())) seen.problems.add(`a request left this Mac: ${host}`)
  })
  context.on('response', (response) => {
    if (!isApi(response.url()) || response.status() < 400 || isExpected(response)) return
    const { pathname } = new URL(response.url())
    seen.problems.add(`Supabase answered ${response.status()} to ${response.request().method()} ${pathname}`)
  })
  context.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText
    // The browser drops requests of a screen the user has already left.
    if (!isApi(request.url()) || reason === 'net::ERR_ABORTED') return
    seen.problems.add(`Supabase call failed (${reason}): ${new URL(request.url()).pathname}`)
  })
  context.on('weberror', (webError) => seen.problems.add(`the page threw: ${webError.error().message}`))
  return seen
}

/** Opens the login screen and proves the app on it talks to the private copy. */
async function openLogin(page, apiUrl) {
  await page.goto('/')
  await page.waitForSelector('input[type=email]')
  const appApiUrl = await page.evaluate(async () => (await import('/src/lib/supabase.ts')).supabase.supabaseUrl)
  if (assertLocalUrl(appApiUrl) !== apiUrl) throw new Error(`The app talks to ${appApiUrl}, not to the private copy.`)
}

async function signIn(page, user) {
  await page.fill('input[type=email]', user.email)
  await page.fill('input[autocomplete=current-password]', user.password)
  await page.click('button[type=submit]')
  await page.waitForSelector('input[type=email]', { state: 'detached' })
}

async function withTimeLimit(work) {
  const timer = new AbortController()
  const tooLong = sleep(FLOW_LIMIT_MS, null, { signal: timer.signal }).then(() => {
    throw new Error(`the flow took more than ${FLOW_LIMIT_MS / 1000} seconds`)
  })
  try {
    return await Promise.race([work, tooLong])
  } finally {
    timer.abort()
  }
}

/** Signs in, plays and checks one flow while collecting what the screen shows. */
async function perform(page, flow, user, apiUrl, frames) {
  await openLogin(page, apiUrl)
  await page.screencast.start({
    size: DEVICES[flow.device].video,
    quality: 90,
    onFrame: ({ data }) => frames.push({ data, at: Date.now() }),
  })
  await sleep(1000)
  await signIn(page, user)
  await flow.play(page)
  if ((await flow.check(page)) === false) throw new Error('check returned false: the end state is not visible')
  await sleep(END_HOLD_MS)
  const endState = await page.screenshot({ type: 'jpeg', quality: 90 })
  await page.screencast.stop()
  frames.push({ data: endState, at: Date.now() })
}

/** Returns the frames, the network hosts and, when the flow failed, why. */
async function playFlow(browser, flow, user, copy) {
  const { viewport, deviceScaleFactor, isMobile, hasTouch } = DEVICES[flow.device]
  const context = await browser.newContext({
    baseURL: `http://127.0.0.1:${copy.appPort}`,
    viewport,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    serviceWorkers: 'block',
  })
  context.setDefaultTimeout(ACTION_LIMIT_MS)
  const seen = await watchContext(context, copy.apiUrl, flow.expectedErrors ?? [])
  await context.addInitScript(showPointer)
  const page = await context.newPage()
  const frames = []
  let failure = ''
  let failureShot
  try {
    await withTimeLimit(perform(page, flow, user, copy.apiUrl, frames))
  } catch (error) {
    failure = stripVTControlCharacters(error.message).split('\n').slice(0, 4).join(' ').trim()
    failureShot = await page.screenshot({ type: 'jpeg', timeout: 5000 }).catch(() => undefined)
  }
  await context.close()
  const reason = [failure, ...seen.problems].filter(Boolean).join('; ')
  const network = { reached: [...seen.reached], blocked: [...seen.blocked] }
  return { frames, network, reason, failureShot }
}

// Video and frames --------------------------------------------------------------------

/** Chrome sends a frame only when the screen changes, so each one lasts until the next. */
async function encodeVideo(frames, size, videoFile) {
  const workDir = `${videoFile}.work`
  mkdirSync(workDir, { recursive: true })
  const lines = frames.map((frame, index) => {
    const file = join(workDir, `${index}.jpg`)
    writeFileSync(file, frame.data)
    const next = frames[index + 1]?.at ?? frame.at + END_HOLD_MS
    return `file '${file}'\nduration ${((next - frame.at) / 1000).toFixed(3)}`
  })
  // The concat reader honours the last duration only when the last file is named again.
  lines.push(`file '${join(workDir, `${frames.length - 1}.jpg`)}'`)
  writeFileSync(join(workDir, 'frames.txt'), lines.join('\n'))
  const { width, height } = size
  const fit = `scale=${width}:${height}:force_original_aspect_ratio=decrease:out_range=tv,`
    + `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=25,format=yuv420p`
  const partFile = join(workDir, 'video.mp4')
  await output('ffmpeg', [
    '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(workDir, 'frames.txt'),
    '-vf', fit, '-c:v', 'libx264', '-crf', '23', '-preset', 'medium',
    '-movflags', '+faststart', '-an', partFile,
  ])
  const bytes = statSync(partFile).size
  if (bytes < VIDEO_LIMIT_BYTES) renameSync(partFile, videoFile)
  rmSync(workDir, { recursive: true, force: true })
  if (bytes >= VIDEO_LIMIT_BYTES) throw new Error(`the video is ${bytes} bytes, over the 30 MiB limit`)
}

/**
 * The screen at evenly spread moments, at most FRAME_GAP_MS apart, so a screen that stayed
 * that long (a flow's pause) is never skipped. The flow's time limit bounds the number.
 * The last frame is the end state.
 */
function saveFrames(frames, framesDir) {
  mkdirSync(framesDir, { recursive: true })
  const first = frames[0].at
  const span = frames.at(-1).at - first
  const count = Math.max(MIN_FRAMES, Math.ceil(span / FRAME_GAP_MS) + 1)
  const picked = new Set()
  for (let step = 0; step < count; step += 1) {
    const moment = first + (span * step) / (count - 1)
    picked.add(frames.findLast((frame) => frame.at <= moment))
  }
  picked.add(frames.at(-1))
  Array.from(picked).forEach((frame, index) => {
    writeFileSync(join(framesDir, `${String(index + 1).padStart(2, '0')}.jpg`), frame.data)
  })
}

// run ----------------------------------------------------------------------------------

function videoFiles(task, flowId) {
  return {
    video: join(task.videosDir, `${flowId}.mp4`),
    rejected: join(task.videosDir, `${flowId}.rejected.mp4`),
    frames: join(task.framesDir, flowId),
  }
}

function flowResult(task, flow, status, details) {
  const { title, user, device, startsFrom, steps, expected, notShown } = flow
  return {
    title,
    user,
    status,
    reason: '',
    video: '',
    videoSha256: '',
    sha: task.sha,
    time: new Date().toISOString(),
    seen: '',
    userName: TEST_USERS.find((testUser) => testUser.role === user).fullName,
    device,
    startsFrom,
    steps,
    expected,
    notShown,
    frames: videoFiles(task, flow.id).frames,
    network: { reached: [], blocked: [] },
    ...details,
  }
}

/** Until a flow is recorded again, nothing of its earlier run may look like a pass. */
function forgetEarlierRun(task, flow) {
  const files = videoFiles(task, flow.id)
  for (const path of Object.values(files)) rmSync(path, { recursive: true, force: true })
  saveFlowResult(task, flow.id, flowResult(task, flow, 'failed', { reason: 'the recording did not finish' }), task.sha)
}

function sha256Of(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** A file saved during the run reaches the recorded app, so its video would match no commit. */
async function assertSameCommit(task, flow) {
  const sha = await output('git', ['rev-parse', 'HEAD'], task.folder)
  const changes = await output('git', ['status', '--porcelain'], task.folder)
  if (sha === task.sha && !changes) return
  forgetEarlierRun(task, flow)
  throw new Error('The task folder changed during the recording. Commit and run again.')
}

async function recordFlow(task, browser, copy, flow) {
  const started = Date.now()
  const user = copy.users.find((testUser) => testUser.role === flow.user)
  const { frames, network, reason, failureShot } = await playFlow(browser, flow, user, copy)
  const files = videoFiles(task, flow.id)
  let failure = reason
  if (!failure) {
    try {
      saveFrames(frames, files.frames)
      await encodeVideo(frames, DEVICES[flow.device].video, files.video)
    } catch (error) {
      failure = error.message
    }
  }
  if (failure) {
    rmSync(files.frames, { recursive: true, force: true })
    mkdirSync(files.frames, { recursive: true })
    // With no screenshot of the moment it broke, the last thing on screen is the evidence.
    const lastSeen = failureShot ?? frames.at(-1)?.data
    if (lastSeen) writeFileSync(join(files.frames, 'failure.jpg'), lastSeen)
  }
  if (!failure) await assertSameCommit(task, flow)
  const details = failure
    ? { reason: failure, network }
    : { video: files.video, videoSha256: sha256Of(files.video), network }
  const status = failure ? 'failed' : 'recorded'
  saveFlowResult(task, flow.id, flowResult(task, flow, status, details), task.sha)
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  log(`${flow.id} ${status} in ${seconds}s${failure ? `: ${failure}` : ` -> ${files.video}`}`)
  log(`${flow.id} reached: ${network.reached.join(', ')}; blocked: ${network.blocked.join(', ') || 'nothing'}`)
  return status
}

async function recordAll(task, flows) {
  await rebuild(task.folder)
  const copy = readCopy()
  const app = await serveApp(task, copy)
  try {
    const browser = await chromium.launch({ channel: 'chrome', args: CHROME_ARGS, slowMo: ACTION_DELAY_MS })
    try {
      const statuses = []
      for (const flow of flows) statuses.push(await recordFlow(task, browser, copy, flow))
      return statuses
    } finally {
      await browser.close()
    }
  } finally {
    await app.close()
  }
}

async function run(task, wantedIds) {
  await assertCommitted(task)
  const flows = await loadFlows(task, wantedIds)
  mkdirSync(task.videosDir, { recursive: true })
  const statuses = await withCopyLock(async () => {
    if (!wantedIds.length) dropRemovedFlows(task, flows)
    for (const flow of flows) forgetEarlierRun(task, flow)
    return recordAll(task, flows)
  })
  return statuses.includes('failed') ? 1 : 0
}

// confirm and status -----------------------------------------------------------------------

function assertOwnVideo(task, flowId, result) {
  if (existsSync(result.video) && sha256Of(result.video) === result.videoSha256) return
  throw new Error(`The video of ${flowId} is missing or is not the one recorded on ${task.branch}. `
    + 'Record it again on this branch.')
}

function confirm(task, flowId, { seen, reject }) {
  if (Boolean(seen?.trim()) === Boolean(reject?.trim())) {
    throw new Error('Use: confirm <flowId> --seen "<what was seen>" or --reject "<what is wrong>"')
  }
  const result = branchEntry(task).flows[flowId]
  if (!result) throw new Error(`No recording of ${flowId} on ${task.branch}.`)
  const allowed = reject ? ['recorded', 'passed'] : ['recorded']
  if (!allowed.includes(result.status)) throw new Error(`${flowId} is ${result.status}: record it again first.`)
  assertOwnVideo(task, flowId, result)
  if (reject) {
    const { rejected } = videoFiles(task, flowId)
    renameSync(result.video, rejected)
    saveFlowResult(task, flowId, { ...result, status: 'rejected', reason: reject, seen: '', video: rejected })
  } else {
    saveFlowResult(task, flowId, { ...result, status: 'passed', seen })
  }
  log(`${flowId} ${reject ? 'rejected' : 'passed'}`)
}

/** For an entry that no longer belongs to this branch: a run of named ids never drops one. */
function forget(task, flowId) {
  const entry = branchEntry(task)
  if (!entry.flows[flowId]) throw new Error(`No recording of ${flowId} on ${task.branch}.`)
  delete entry.flows[flowId]
  saveBranchEntry(task, entry)
  log(`${flowId} forgotten on ${task.branch}`)
}

function status(task) {
  log(`record: ${task.recordFile}`)
  const flows = Object.entries(branchEntry(task).flows)
  if (!flows.length) log(`nothing recorded on ${task.branch}`)
  for (const [id, result] of flows) {
    const old = result.sha === task.sha ? '' : ' (older commit)'
    log(`${id} ${result.status}${old} ${result.title}${result.reason ? `: ${result.reason}` : ''}`)
    if (result.video) log(`  video: ${result.video}`)
  }
}

// page --------------------------------------------------------------------------------------

function escapeHtml(text) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  return String(text).replace(/[&<>"']/g, (character) => entities[character])
}

function pageSection([id, result]) {
  const steps = result.steps.map((step) => `<li dir="auto">${escapeHtml(step)}</li>`).join('')
  return `<section>
<h2 dir="auto">${escapeHtml(id)} · ${escapeHtml(result.title)}</h2>
<p class="label">${PRIVATE_COPY_LABEL}</p>
<video class="${escapeHtml(result.device)}" controls playsinline preload="metadata" src="${escapeHtml(id)}.mp4"></video>
<dl>
<dt>Test user</dt><dd>${escapeHtml(result.user)}, <bdi>${escapeHtml(result.userName)}</bdi>, on a ${escapeHtml(result.device)}</dd>
<dt>Starts from</dt><dd dir="auto">${escapeHtml(result.startsFrom)}</dd>
<dt>Steps</dt><dd><ol>${steps}</ol></dd>
<dt>Expected result</dt><dd dir="auto">${escapeHtml(result.expected)}</dd>
<dt>Checked in the frames</dt><dd dir="auto">${escapeHtml(result.seen)}</dd>
<dt>Not shown</dt><dd dir="auto">${escapeHtml(result.notShown)}</dd>
<dt>Commit</dt><dd>${escapeHtml(result.sha.slice(0, 7))}</dd>
</dl>
</section>`
}

function pageHtml(task, passed) {
  const title = `QA videos: ${escapeHtml(task.slug)}`
  const about = `Videos of the flows that passed in the Yahpaz task ${task.slug}. `
    + 'Every video is from a private test copy with made-up data.'
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="claude:search" content="${escapeHtml(about)}">
<style>
:root { color-scheme: light dark; }
body { margin: 0 auto; max-width: 60rem; padding: 1rem; font: 1rem/1.5 system-ui, sans-serif;
  background: light-dark(#f6f7f9, #14171c); color: light-dark(#1b2130, #e8eaf0); overflow-wrap: anywhere; }
section { margin: 1.5rem 0; padding: 1rem; border-radius: .75rem; background: light-dark(#fff, #1e222a); }
h1, h2 { line-height: 1.25; }
h2 { margin-top: 0; font-size: 1.2rem; }
video { display: block; width: 100%; height: auto; max-height: 80vh; background: #000; }
video.phone { max-width: 22rem; margin: 0 auto; }
.label { font-weight: 600; color: light-dark(#8a4b00, #ffc46b); }
dt { margin-top: .75rem; font-weight: 600; }
dd { margin: 0; }
ol { margin: 0; padding-inline-start: 1.5rem; }
</style>
</head>
<body>
<h1>${title}</h1>
<p>One video per flow that passed. Every video is from a private test copy with made-up data.</p>
${passed.map(pageSection).join('\n')}
</body>
</html>
`
}

function buildPage(task) {
  const flows = Object.entries(branchEntry(task).flows)
  const passed = flows.filter(([, result]) => result.status === 'passed')
  rmSync(task.publishDir, { recursive: true, force: true })
  if (!passed.length) throw new Error(`No passed flow on ${task.branch}, so there is no page.`)
  for (const [id, result] of passed) assertOwnVideo(task, id, result)
  mkdirSync(task.publishDir, { recursive: true })
  for (const [id, result] of passed) copyFileSync(result.video, join(task.publishDir, `${id}.mp4`))
  writeFileSync(join(task.publishDir, 'index.html'), pageHtml(task, passed))
  log(`page: ${join(task.publishDir, 'index.html')}`)
  for (const [id] of passed) log(`video: ${join(task.publishDir, `${id}.mp4`)}`)
  for (const [id, result] of flows) {
    if (result.status !== 'passed') log(`left out: ${id} (${result.status})`)
    else if (result.sha !== task.sha) log(`warning: ${id} was recorded on an older commit`)
  }
}

// Command line --------------------------------------------------------------------------------

async function main() {
  const { values, positionals } = parseArgs({
    options: { 'task-folder': { type: 'string' }, seen: { type: 'string' }, reject: { type: 'string' } },
    allowPositionals: true,
  })
  const [command, ...ids] = positionals
  const task = await openTask(values['task-folder'])
  if (command === 'run') return run(task, ids)
  if (command === 'confirm' && ids.length === 1) confirm(task, ids[0], values)
  else if (command === 'forget' && ids.length === 1) forget(task, ids[0])
  else if (command === 'page') buildPage(task)
  else if (command === 'status') status(task)
  else throw new Error('Use: record.mjs run [flowId ...] | confirm <flowId> | forget <flowId> | page | status')
  return 0
}

main().then(
  (exitCode) => process.exit(exitCode),
  (error) => {
    console.error(`[record] ${error.message}`)
    process.exit(2)
  },
)
