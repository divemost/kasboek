import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Installing on Windows through the app's update code: what happens when the helper can't start,
// the backup fails or this is a per-machine install. A stand-in for GitHub; all data is invented.
const BODY = Buffer.from('kasboek-update-'.repeat(100))
const SHA = createHash('sha256').update(BODY).digest('hex')

const env = vi.hoisted(() => ({
  data: '',
  helper: '',
  unlocked: false,
  /** The installed app has no start arguments; a development run does and can't update (the stand-in for GitHub is only used then). */
  packaged: false,
  backupFails: false,
  /** What the started helper does: 'blocked' (spawn error), 'exited', or 'silent' (never writes `started`). */
  helperActs: 'silent' as 'blocked' | 'exited' | 'silent'
}))
vi.mock('electron', () => ({
  app: { get isPackaged() { return env.packaged }, getVersion: () => '0.0.1', quit: vi.fn(), getAppPath: () => '' },
  nativeTheme: { shouldUseDarkColors: false },
  net: { fetch: (url: string, init?: RequestInit) => fetch(url, init) },
  shell: { openPath: vi.fn(async () => ''), openExternal: vi.fn() }
}))
vi.mock('node:child_process', () => ({
  spawn: () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() })
    if (env.helperActs !== 'silent') setTimeout(() => child.emit(env.helperActs === 'blocked' ? 'error' : 'exit', new Error('x')), 20)
    return child
  }
}))
vi.mock('../src/main/paths', () => ({ paths: { get dataDir() { return env.data }, get safetyDir() { return join(env.data, 'safety') } } }))
vi.mock('../src/main/prefs', () => ({ getPrefs: () => ({ theme: 'light', language: 'en', welcomeDone: true, updateCheck: true }) }))
vi.mock('../src/main/session', () => ({ broadcast: vi.fn(), get isUnlocked() { return () => env.unlocked } }))
vi.mock('../src/main/transfer/service', () => ({
  stamp: () => 'x',
  writeTransfer: vi.fn(async () => {
    if (env.backupFails) throw new Error('ENOSPC: no space left on device')
  })
}))
vi.mock('../src/main/mcp/channel', () => ({ helperPath: () => env.helper }))

let server: Server
let base = ''
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/latest') {
      const names = ['Kasboek-9.9.9-win-x64.msi', 'Kasboek-9.9.9-win-arm64.msi']
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ tag_name: 'v9.9.9', body: '## What’s new\nTest', html_url: 'https://github.com/divemost/kasboek/releases/tag/v9.9.9', assets: names.map((name) => ({ name, size: BODY.length, browser_download_url: `${base}/dl/${name}`, digest: `sha256:${SHA}` })) }))
      return
    }
    res.end(BODY)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  server.closeAllConnections()
  await new Promise((r) => server.close(r))
})

const realPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!
const realExec = process.execPath
const savedEnv = { LOCALAPPDATA: process.env['LOCALAPPDATA'], ProgramFiles: process.env['ProgramFiles'] }
const restoreEnv = (key: 'LOCALAPPDATA' | 'ProgramFiles'): void => {
  if (savedEnv[key] === undefined) delete process.env[key]
  else process.env[key] = savedEnv[key]
}

/** A Windows install of this folder: Kasboek.exe in a per-user folder (or any folder) and a helper to copy. */
function windowsInstall(exeUnderLocalAppData: boolean): void {
  const local = mkdtempSync(join(tmpdir(), 'kasboek-local-'))
  const folder = exeUnderLocalAppData ? join(local, 'Programs', 'Kasboek') : mkdtempSync(join(tmpdir(), 'kasboek-elsewhere-'))
  mkdirSync(join(folder, 'resources'), { recursive: true })
  const exe = join(folder, 'Kasboek.exe')
  writeFileSync(exe, '')
  env.helper = join(local, 'kasboek-mcp.exe')
  writeFileSync(env.helper, 'helper')
  process.env['LOCALAPPDATA'] = local
  delete process.env['ProgramFiles']
  Object.defineProperty(process, 'execPath', { value: exe, configurable: true })
}

beforeEach(() => {
  env.data = mkdtempSync(join(tmpdir(), 'kasboek-data-'))
  env.unlocked = false
  env.packaged = false
  env.backupFails = false
  env.helperActs = 'silent'
  process.env['KASBOEK_UPDATE_API'] = `${base}/latest`
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true })
  vi.resetModules()
})
afterEach(() => {
  Object.defineProperty(process, 'platform', realPlatform)
  Object.defineProperty(process, 'execPath', { value: realExec, configurable: true })
  restoreEnv('LOCALAPPDATA')
  restoreEnv('ProgramFiles')
  delete process.env['KASBOEK_UPDATE_API']
  vi.useRealTimers()
  rmSync(env.data, { recursive: true, force: true })
})

/** The update code with a downloaded file, ready to install. */
async function readyUpdate(): Promise<typeof import('../src/main/update')> {
  const update = await import('../src/main/update')
  expect((await update.checkForUpdate()).state).toBe('available')
  expect((await update.downloadUpdate()).state).toBe('ready')
  return update
}

/** Runs the install with the clock moved on by hand (the start of the helper waits up to 8 seconds). */
async function install(update: typeof import('../src/main/update')): Promise<{ error: unknown }> {
  env.packaged = true
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  const run = update.installUpdate().then(
    () => ({ error: null }),
    (error: unknown) => ({ error })
  )
  await vi.advanceTimersByTimeAsync(10_000)
  const result = await run
  vi.useRealTimers()
  return result
}

const codeOf = (e: unknown): unknown => (e as { code?: unknown }).code

describe('installing the update on Windows', () => {
  it('refuses a per-machine install before anything is changed, and says where to get the installer', async () => {
    windowsInstall(false)
    env.unlocked = true
    const update = await readyUpdate()
    const { error } = await install(update)
    expect(codeOf(error)).toBe('update.per_machine')
    expect((error as Error).message).toContain('github.com/divemost/kasboek/releases')
    const status = update.updateStatus()
    expect(status.state).toBe('ready')
    expect(status.errorCode).toBe('update.per_machine')
    expect(existsSync(join(env.data, 'updates', 'pending.json'))).toBe(false)
    expect(existsSync(join(env.data, 'updates', 'apply.json'))).toBe(false)
  })

  it('gives a failing safety backup its own code', async () => {
    windowsInstall(true)
    env.unlocked = true
    env.backupFails = true
    const update = await readyUpdate()
    const { error } = await install(update)
    expect(codeOf(error)).toBe('update.backup_failed')
    expect(update.updateStatus()).toMatchObject({ state: 'ready', errorCode: 'update.backup_failed', logDir: null })
    expect(update.updateStatus().error).toContain('ENOSPC')
  })

  it.each([
    ['blocked', 'update.helper_blocked'],
    ['exited', 'update.helper_exited'],
    ['silent', 'update.helper_timeout']
  ] as const)('tells a helper that is %s apart: %s', async (acts, code) => {
    windowsInstall(true)
    env.helperActs = acts
    const update = await readyUpdate()
    const { error } = await install(update)
    expect(codeOf(error)).toBe(code)
    const status = update.updateStatus()
    expect(status).toMatchObject({ state: 'ready', errorCode: code, logDir: join(env.data, 'updates') })
    // Kasboek stays as it was: no note about a pending update is left.
    expect(existsSync(join(env.data, 'updates', 'pending.json'))).toBe(false)
  })

  it('keeps the logs of the earlier try before a new one removes its result', async () => {
    windowsInstall(true)
    env.helperActs = 'exited'
    const update = await readyUpdate()
    const updates = join(env.data, 'updates')
    writeFileSync(join(updates, 'helper.log'), 'the first try')
    writeFileSync(join(updates, 'result.json'), '{"outcome":"busy"}')
    await install(update)
    const kept = join(env.data, 'updates-last')
    expect(readFileSync(join(kept, 'helper.log'), 'utf8')).toBe('the first try')
    expect(readFileSync(join(kept, 'result.json'), 'utf8')).toBe('{"outcome":"busy"}')
    expect(existsSync(join(updates, 'result.json'))).toBe(false)
  })

  it('opens the log folder of the update, and nothing else', async () => {
    windowsInstall(true)
    env.helperActs = 'exited'
    const update = await readyUpdate()
    await install(update)
    const { shell } = await import('electron')
    expect(await update.openUpdateLogs()).toBe(true)
    expect(shell.openPath).toHaveBeenLastCalledWith(join(env.data, 'updates'))
  })
})
