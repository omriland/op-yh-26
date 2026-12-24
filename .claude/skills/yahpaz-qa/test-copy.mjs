#!/usr/bin/env node
/**
 * The private copy of Yahpaz on this Mac, used to record QA videos: a local
 * Supabase in its own colima profile, built from one task folder's migrations
 * and edge functions, with five test users and invented data.
 *
 *   node .claude/skills/yahpaz-qa/test-copy.mjs start
 *   node .claude/skills/yahpaz-qa/test-copy.mjs rebuild --task-folder <path>
 *   node .claude/skills/yahpaz-qa/test-copy.mjs status
 *   node .claude/skills/yahpaz-qa/test-copy.mjs stop
 *
 * It only talks to 127.0.0.1 / localhost, gets no outside sending keys and reads
 * no .env file. Its containers can open no connection outside their own network,
 * except while the edge functions first download their modules.
 */

import { execFile, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs, promisify } from 'node:util'

const STATE_DIR = join(homedir(), '.local/state/yahpaz-harness/qa/copy')
const WORK_DIR = join(STATE_DIR, 'workdir')
const FUNCTIONS_DIR = join(WORK_DIR, 'supabase/functions')
const REPLAY_DIR = join(STATE_DIR, 'replay')
const FUNCTIONS_ENV_FILE = join(STATE_DIR, 'functions.env')
const SERVE_STATE_FILE = join(STATE_DIR, 'functions-serve.json')
const SERVE_LOG_FILE = join(STATE_DIR, 'functions-serve.log')
const COPY_FILE = join(STATE_DIR, 'copy.json')
const SAMPLE_DATA_FILE = fileURLToPath(new URL('./sample-data.sql', import.meta.url))

const PROFILE = 'yahpaz-qa'
const DB_CONTAINER = `supabase_db_${PROFILE}`
const NETWORK = `supabase_network_${PROFILE}`
const API_PORT = 55321
const DB_PORT = 55322
const LOCK_PORT = 55399
/** The edge functions' CORS list allows local app origins on ports 5173-5179 only. */
export const APP_PORT = 5179
const UNUSED_SERVICES = 'studio,imgproxy,mailpit,postgres-meta,logflare,vector,supavisor'
/** Some migrations schedule calls to this host. Inside the database it leads nowhere. */
const LIVE_HOST = 'rtvizpsfvtjowbimugns.supabase.co'
/** Migrations that only load real members' records. The copy holds invented data, so they are left out. */
const REAL_DATA_MIGRATIONS = ['20261207140000_fuel_legacy_balances_data.sql']
const LOCK_WAIT_MS = 20 * 60_000
const FUNCTIONS_LOAD_LIMIT_MS = 5 * 60_000
const FUNCTIONS_STOP_LIMIT_MS = 10_000

/** Local only: the accounts exist in this copy and nowhere else. */
const TEST_PASSWORD = 'LocalQa!2026-copy'

export const TEST_USERS = [
  testUser('responder', 'נועם ברקת', 'בדיקה-1', ['responder']),
  testUser('shift_lead', 'תמר אלון', 'בדיקה-2', ['shift_lead', 'responder']),
  testUser('shift_manager', 'איתי רימון', 'בדיקה-3', ['shift_manager', 'shift_lead', 'responder']),
  testUser('admin', 'מיכל ארז', 'בדיקה-4', ['admin', 'shift_manager', 'shift_lead', 'responder']),
  testUser('super_admin', 'אורי דקל', 'בדיקה-5', [
    'super_admin', 'admin', 'shift_manager', 'shift_lead', 'responder',
  ]),
]

/** Other members of the invented unit. They have no password and never sign in. */
const UNIT_MEMBERS = [
  unitMember(1, 'יעל שקד'),
  unitMember(2, 'עומר גפן'),
  unitMember(3, 'שירה תמיר'),
]

function testUser(role, fullName, callsign, storedRoles) {
  const email = `qa-${role.replace('_', '-')}@yahpaz.test`
  return { role, email, password: TEST_PASSWORD, fullName, callsign, storedRoles }
}

function unitMember(number, fullName) {
  const email = `unit-${number}@yahpaz.test`
  return { email, fullName, callsign: `בדיקה-${number + 5}`, storedRoles: ['responder'] }
}

function log(message) {
  console.log(`[test-copy] ${message}`)
}

// Child processes --------------------------------------------------------------

/** A short list on purpose: no API key or token from the person's shell gets through. */
function childEnv(extra = {}) {
  const { PATH, HOME, TMPDIR, LANG } = process.env
  return {
    PATH,
    HOME,
    TMPDIR,
    LANG,
    DOCKER_HOST: `unix://${join(homedir(), '.colima', PROFILE, 'docker.sock')}`,
    DO_NOT_TRACK: '1',
    SUPABASE_TELEMETRY_DISABLED: '1',
    ...extra,
  }
}

async function run(command, args, { env, cwd } = {}) {
  try {
    const { stdout } = await promisify(execFile)(command, args, {
      cwd: cwd ?? STATE_DIR,
      env: childEnv(env),
      maxBuffer: 64 * 1024 * 1024,
    })
    return stdout
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().split('\n').slice(-30)
    throw new Error(`${command} ${args.join(' ')} failed:\n${output.join('\n')}`)
  }
}

function supabase(...args) {
  return run('supabase', [...args, '--workdir', WORK_DIR])
}

export function assertLocalUrl(url) {
  const { hostname } = new URL(url)
  if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
    throw new Error(`Refusing: the private copy only talks to 127.0.0.1 or localhost, not ${hostname}.`)
  }
  return url
}

// Lock ---------------------------------------------------------------------------

/**
 * The lock is a listening local port: the system frees it when its owner dies,
 * so a dead owner can never leave it behind.
 */
function tryLock() {
  return new Promise((done, fail) => {
    const server = createServer((socket) => socket.end(String(process.pid)))
    server.once('error', (error) => (error.code === 'EADDRINUSE' ? done(null) : fail(error)))
    server.listen(LOCK_PORT, '127.0.0.1', () => done(server))
  })
}

function lockOwner() {
  return new Promise((done) => {
    let owner = ''
    const socket = connect(LOCK_PORT, '127.0.0.1')
    socket.on('data', (chunk) => (owner += chunk))
    socket.on('close', () => done(owner || null))
    socket.on('error', () => {})
  })
}

/** Runs `work` while no other process can rebuild, record on or stop the copy. */
export async function withCopyLock(work) {
  const deadline = Date.now() + LOCK_WAIT_MS
  let server = await tryLock()
  if (!server) log(`waiting for the copy, held by process ${await lockOwner()}`)
  while (!server) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the private copy lock.')
    await sleep(1000)
    server = await tryLock()
  }
  try {
    return await work()
  } finally {
    server.close()
  }
}

// Engine and local Supabase -----------------------------------------------------

async function engineIsUp() {
  return run('docker', ['info', '--format', '{{.ServerVersion}}']).then(() => true, () => false)
}

async function ensureEngine() {
  mkdirSync(STATE_DIR, { recursive: true })
  if (await engineIsUp()) return
  log('starting the engine (colima)')
  await run('colima', [
    'start', '--profile', PROFILE,
    '--cpus', '4', '--memory', '8',
    '--activate=false', '--ssh-config=false',
    '--vm-type', 'vz', '--mount-type', 'virtiofs',
    '--mount', `${STATE_DIR}:w`,
  ])
}

function writeSupabaseConfig(openFunctions) {
  const functionBlocks = openFunctions.map((name) => `[functions.${name}]\nverify_jwt = false\n`)
  const config = `project_id = "${PROFILE}"

[api]
port = ${API_PORT}

[db]
port = ${DB_PORT}
shadow_port = 55320
major_version = 17

[db.migrations]
enabled = false

[db.seed]
enabled = false

[auth]
site_url = "http://127.0.0.1:${APP_PORT}"
enable_signup = false

[analytics]
enabled = false

[studio]
enabled = false

[storage]
file_size_limit = "50MiB"

${functionBlocks.join('\n')}`
  mkdirSync(join(WORK_DIR, 'supabase'), { recursive: true })
  writeFileSync(join(WORK_DIR, 'supabase/config.toml'), config)
}

/** The functions the deploy workflow publishes with --no-verify-jwt. */
function functionsWithoutJwtCheck(taskFolder) {
  const workflow = readFileSync(join(taskFolder, '.github/workflows/deploy-edge-functions.yml'), 'utf8')
  const loops = workflow.matchAll(/for fn in ([^;\n]+); do((?:(?!done)[\s\S])*)done/g)
  return [...loops]
    .filter(([, , body]) => body.includes('--no-verify-jwt'))
    .flatMap(([, names]) => names.trim().split(/\s+/))
}

function copyFunctions(taskFolder) {
  rmSync(FUNCTIONS_DIR, { recursive: true, force: true })
  cpSync(join(taskFolder, 'supabase/functions'), FUNCTIONS_DIR, {
    recursive: true,
    filter: (source) => !basename(source).startsWith('.env') && basename(source) !== 'node_modules',
  })
}

/** Local values only, and none of them can send anything. */
function writeFunctionsEnv() {
  const appUrl = `http://127.0.0.1:${APP_PORT}`
  writeFileSync(
    FUNCTIONS_ENV_FILE,
    [
      `INVITE_REDIRECT_TO=${appUrl}/`,
      `IOS_ENROLL_PUBLIC_BASE=${appUrl}`,
      'FILL_TOKEN_SECRET=local-qa-copy-only',
      'PRIVACY_PAGE_SECRET=local-qa-copy-only',
      '',
    ].join('\n'),
  )
}

/** Keys and addresses of the running stack, or null when it is down. */
async function stackInfo() {
  const output = await supabase('status', '-o', 'json').catch(() => null)
  if (!output) return null
  const status = JSON.parse(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1))
  // A half-started stack reports no addresses.
  if (!status.API_URL || !status.DB_URL) return null
  return {
    apiUrl: assertLocalUrl(status.API_URL),
    dbUrl: assertLocalUrl(status.DB_URL),
    anonKey: status.ANON_KEY,
    serviceRoleKey: status.SERVICE_ROLE_KEY,
  }
}

async function startStack() {
  log('starting local Supabase')
  // Clears what an interrupted run left half up. The data volume is kept.
  await supabase('stop')
  await supabase('start', '--exclude', UNUSED_SERVICES)
  await stopScheduledCalls()
  await blockOutsideTraffic()
}

/** Keeps the database's scheduled jobs from reaching the live project. */
async function stopScheduledCalls() {
  await run('docker', [
    'exec', '--user', 'root', DB_CONTAINER, 'sh', '-c',
    `grep -q ${LIVE_HOST} /etc/hosts || echo '127.0.0.1 ${LIVE_HOST}' >> /etc/hosts`,
  ])
  const psql = ['exec', DB_CONTAINER, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1']
  await run('docker', [...psql, '-c', 'alter system set cron.launch_active_jobs = off'])
  await run('docker', [...psql, '-c', 'select pg_reload_conf()'])
}

// Outside traffic ----------------------------------------------------------------

/** The containers' firewall chain in the engine's machine. This script owns every rule in it. */
function firewall(...rule) {
  return run('colima', ['ssh', '--profile', PROFILE, '--', 'sudo', 'iptables', ...rule])
}

function allowOutsideTraffic() {
  return firewall('-F', 'DOCKER-USER')
}

/** No container of the copy can open a connection outside their own network. */
async function blockOutsideTraffic() {
  const format = '{{(index .IPAM.Config 0).Subnet}}'
  const subnet = (await run('docker', ['network', 'inspect', NETWORK, '--format', format])).trim()
  await allowOutsideTraffic()
  await firewall(
    '-I', 'DOCKER-USER', '-s', subnet, '!', '-d', subnet,
    '-m', 'conntrack', '--ctstate', 'NEW', '-j', 'REJECT',
  )
}

// Edge functions ----------------------------------------------------------------

function readJson(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
}

/** The pid of the functions server this script started, if it is still that process. */
async function servingPid() {
  const pid = readJson(SERVE_STATE_FILE)?.pid
  if (!pid) return null
  const command = await run('ps', ['-o', 'command=', '-p', String(pid)]).catch(() => '')
  return command.includes(WORK_DIR) ? pid : null
}

async function functionsServerExits() {
  const deadline = Date.now() + FUNCTIONS_STOP_LIMIT_MS
  while (await servingPid()) {
    if (Date.now() > deadline) return false
    await sleep(200)
  }
  return true
}

/** `pid` leads the process group this script started, so the signals reach all of it. */
async function endFunctionsServer(pid) {
  process.kill(-pid, 'SIGTERM')
  if (await functionsServerExits()) return
  process.kill(-pid, 'SIGKILL')
  if (await functionsServerExits()) return
  throw new Error(`The edge functions server (process ${pid}) did not stop, even after SIGKILL.`)
}

async function stopFunctions() {
  const pid = await servingPid()
  if (pid) await endFunctionsServer(pid)
  rmSync(SERVE_STATE_FILE, { force: true })
}

async function functionAnswers(apiUrl, name) {
  const response = await fetch(`${apiUrl}/functions/v1/${name}`, {
    method: 'OPTIONS',
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)
  return response !== null && response.status < 500
}

/**
 * Starts every function once, so its modules are downloaded and cached while
 * outside traffic is still allowed. A preflight request runs none of its work.
 */
async function loadEveryFunction(apiUrl) {
  const names = readdirSync(FUNCTIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name)
  const deadline = Date.now() + FUNCTIONS_LOAD_LIMIT_MS
  for (const name of names) {
    while (!(await functionAnswers(apiUrl, name))) {
      if (Date.now() > deadline) throw new Error(`The edge function ${name} did not start. See ${SERVE_LOG_FILE}`)
      await sleep(500)
    }
  }
}

/** Serves the copied functions in the background; it outlives this command. */
async function serveFunctions(apiUrl) {
  await stopFunctions()
  writeFunctionsEnv()
  await allowOutsideTraffic()
  try {
    await startFunctionsServer(apiUrl)
    await loadEveryFunction(apiUrl)
  } catch (error) {
    await stopFunctions()
    throw error
  } finally {
    await blockOutsideTraffic()
  }
}

async function startFunctionsServer(apiUrl) {
  const logFile = openSync(SERVE_LOG_FILE, 'w')
  const server = spawn(
    'supabase',
    ['functions', 'serve', '--env-file', FUNCTIONS_ENV_FILE, '--workdir', WORK_DIR],
    { cwd: STATE_DIR, env: childEnv(), detached: true, stdio: ['ignore', logFile, logFile] },
  )
  server.unref()
  writeFileSync(SERVE_STATE_FILE, JSON.stringify({ pid: server.pid }))
  const deadline = Date.now() + 180_000
  // The old container may still answer for a moment, so wait for the new server's own line first.
  while (!/Serving functions/i.test(readFileSync(SERVE_LOG_FILE, 'utf8')) || !(await functionAnswers(apiUrl, 'admin-users'))) {
    if (Date.now() > deadline || !(await servingPid())) {
      throw new Error(`The edge functions did not start. See ${SERVE_LOG_FILE}`)
    }
    await sleep(500)
  }
}

// Users and data ---------------------------------------------------------------

async function createAuthUser(stack, user) {
  const response = await fetch(`${stack.apiUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: stack.serviceRoleKey,
      Authorization: `Bearer ${stack.serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: user.email,
      password: user.password,
      email_confirm: true,
      user_metadata: { full_name: user.fullName, callsign: user.callsign },
    }),
  })
  if (!response.ok) throw new Error(`Creating ${user.email} failed: ${await response.text()}`)
}

/**
 * Written as the database owner, with no signed-in user: the way the server
 * itself sets roles and flags, so every guard trigger stays on.
 */
function testProfilesSql() {
  return [...TEST_USERS, ...UNIT_MEMBERS].map((user) => {
    const id = `(select id from public.profiles where email = '${user.email}')`
    const roles = user.storedRoles.map((role) => `(${id}, '${role}')`).join(', ')
    return `update public.profiles set active = true, invite_pending = false,
  must_change_password = false, otp_login_enabled = false, otp_users_page_enabled = false,
  volunteer_status = 'active_volunteer' where email = '${user.email}';
insert into public.user_roles (user_id, role) values ${roles} on conflict (user_id, role) do nothing;`
  }).join('\n')
}

/**
 * A copy of the task folder's replay script and migrations: the script replays
 * the folder it sits in, and the real-data migrations must not be in it.
 */
function stageReplay(taskFolder) {
  rmSync(REPLAY_DIR, { recursive: true, force: true })
  for (const part of ['scripts/app-review-demo/test', 'supabase/migrations']) {
    cpSync(join(taskFolder, part), join(REPLAY_DIR, part), {
      recursive: true,
      filter: (source) => !REAL_DATA_MIGRATIONS.includes(basename(source)),
    })
  }
}

function replay(dbUrl, sqlFiles, env = {}) {
  const script = join(REPLAY_DIR, 'scripts/app-review-demo/test/run-local-db.sh')
  return run('bash', [script, ...sqlFiles], { env: { DB_URL: dbUrl, ...env } })
}

async function fillDatabase(taskFolder, stack) {
  log('replaying migrations')
  stageReplay(taskFolder)
  // Given no SQL file the script runs its own isolation test, so give it an empty one.
  const emptyFile = join(STATE_DIR, 'nothing.sql')
  writeFileSync(emptyFile, '')
  await replay(stack.dbUrl, [emptyFile])
  log('creating the test users and sample data')
  await Promise.all([...TEST_USERS, ...UNIT_MEMBERS].map((user) => createAuthUser(stack, user)))
  const profilesFile = join(STATE_DIR, 'test-profiles.sql')
  writeFileSync(profilesFile, testProfilesSql())
  await replay(stack.dbUrl, [profilesFile, SAMPLE_DATA_FILE], { SKIP_MIGRATIONS: '1' })
}

// Commands ------------------------------------------------------------------------

/** What the recorder needs: local addresses, the public key and the users. */
export function readCopy() {
  const copy = readJson(COPY_FILE)
  if (copy) assertLocalUrl(copy.apiUrl)
  return copy
}

function writeCopy(taskFolder, stack) {
  const { apiUrl, dbUrl, anonKey } = stack
  const users = TEST_USERS.map(({ role, email, password, fullName, callsign }) => ({
    role, email, password, fullName, callsign,
  }))
  const copy = { apiUrl, dbUrl, anonKey, appPort: APP_PORT, taskFolder, users }
  writeFileSync(COPY_FILE, JSON.stringify(copy, null, 2))
}

/** Brings up whatever is down. Quick when everything is already running. */
export async function start() {
  await ensureEngine()
  if (!existsSync(join(WORK_DIR, 'supabase/config.toml'))) writeSupabaseConfig([])
  if (await stackInfo()) {
    await stopScheduledCalls()
    await blockOutsideTraffic()
  } else await startStack()
  const stack = await stackInfo()
  if (!readCopy()) log('the copy is not built yet: run rebuild --task-folder <path>')
  if (existsSync(FUNCTIONS_DIR) && !(await servingPid())) await serveFunctions(stack.apiUrl)
  return stack
}

/** A fresh database and functions from `taskFolder`. The caller holds the lock. */
export async function rebuild(taskFolder) {
  const folder = resolve(taskFolder)
  if (!existsSync(join(folder, 'supabase/migrations'))) {
    throw new Error(`Not a task folder (no supabase/migrations): ${folder}`)
  }
  await ensureEngine()
  rmSync(COPY_FILE, { force: true })
  await stopFunctions()
  writeSupabaseConfig(functionsWithoutJwtCheck(folder))
  copyFunctions(folder)
  log('removing the old local database')
  await supabase('stop', '--no-backup')
  await startStack()
  const stack = await stackInfo()
  await fillDatabase(folder, stack)
  log('serving the edge functions')
  await serveFunctions(stack.apiUrl)
  writeCopy(folder, stack)
}

async function status() {
  const engine = await engineIsUp()
  const stack = engine ? await stackInfo() : null
  log(`engine: ${engine ? 'running' : 'stopped'}`)
  log(`local Supabase: ${stack ? stack.apiUrl : 'stopped'}`)
  log(`edge functions: ${(await servingPid()) ? 'served' : 'stopped'}`)
  log(`built from: ${readCopy()?.taskFolder ?? 'nothing yet'}`)
  log(`lock: ${(await lockOwner()) ?? 'free'}`)
  log(`users and addresses: ${COPY_FILE}`)
}

async function stop() {
  if (!(await engineIsUp())) return log('already stopped')
  await stopFunctions()
  await supabase('stop')
  await run('colima', ['stop', '--profile', PROFILE])
  log('stopped')
}

async function main() {
  const { values, positionals } = parseArgs({
    options: { 'task-folder': { type: 'string' } },
    allowPositionals: true,
  })
  const command = positionals[0]
  mkdirSync(STATE_DIR, { recursive: true })
  const started = Date.now()
  if (command === 'start') await withCopyLock(start)
  else if (command === 'rebuild' && values['task-folder']) {
    await withCopyLock(() => rebuild(values['task-folder']))
  } else if (command === 'status') await status()
  else if (command === 'stop') await withCopyLock(stop)
  else throw new Error('Use: test-copy.mjs start | rebuild --task-folder <path> | status | stop')
  log(`${command} done in ${((Date.now() - started) / 1000).toFixed(1)}s`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(`[test-copy] ${error.message}`)
    process.exit(1)
  })
}
