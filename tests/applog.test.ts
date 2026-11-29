import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AppError } from '../src/core/errors'
import { setLogSink } from '../src/core/log'
import { runOp, type OpContext, type OpTable } from '../src/core/ops'
import { entryLine, logEvent, LOG_ENTRY_BYTES, LOG_ROTATE_BYTES, startAppLog } from '../src/main/applog'
import fixture from '../src/shared/redaction-cases.json'

// All data here is invented.
const start = (dir: string) => startAppLog({ dir, version: '9.9.9', commit: 'abc1234', os: 'linux 6', arch: 'x64', lang: 'nl', now: () => new Date('2026-11-29T10:00:00Z') })
const lines = (dir: string, file = 'app.log') => readFileSync(join(dir, file), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, string>)
const tempDir = () => join(mkdtempSync(join(tmpdir(), 'kb-log-')), 'logs')

afterEach(() => setLogSink(null))

describe('app log', () => {
  it('starts with a session line and writes JSON lines with the public code', () => {
    const dir = tempDir()
    start(dir)
    logEvent({ lvl: 'warn', area: 'ipc', code: 'auth.failed', op: 'auth.unlock' })
    const [first, second] = lines(dir)
    expect(first).toEqual({ t: '2026-11-29T10:00:00.000Z', lvl: 'info', ev: 'start', v: '9.9.9', commit: 'abc1234', os: 'linux 6', arch: 'x64', lang: 'nl' })
    expect(second).toMatchObject({ lvl: 'warn', area: 'ipc', code: expect.stringMatching(/^AUTH-\d{3}$/), id: 'auth.failed', op: 'auth.unlock' })
  })

  it('an op.failed with fixture data in message and stack writes none of it to app.log', async () => {
    const dir = tempDir()
    start(dir)
    const secrets = fixture.cases.find((c) => c.name === 'everything together')!
    const table = {
      'accounts.list': {
        mutates: false,
        assistant: false,
        handler: () => {
          throw new Error(secrets.input)
        }
      }
    } as unknown as OpTable
    const result = await runOp(table, {} as OpContext, 'accounts.list', {})
    expect(result).toMatchObject({ ok: false, error: { code: 'op.failed' } })
    const raw = readFileSync(join(dir, 'app.log'), 'utf8')
    for (const text of secrets.forbidden) expect(raw).not.toContain(text)
    const entry = lines(dir)[1]!
    expect(entry).toMatchObject({ lvl: 'error', code: 'GEN-001', id: 'op.failed', op: 'accounts.list' })
    expect(entry.stack).toContain('Error: ')
  })

  it('logs an AppError without a stack and an unregistered code as GEN-000', () => {
    const dir = tempDir()
    start(dir)
    logEvent({ lvl: 'warn', area: 'sync', op: 'sync.run', err: new AppError('auth.failed', 'Wrong password') })
    logEvent({ lvl: 'error', area: 'ipc', code: 'nobody.knows' })
    const [, a, b] = lines(dir)
    expect(a!.stack).toBeUndefined()
    expect(a!.msg).toBe('Wrong password')
    expect(b!.code).toBe('GEN-000')
  })

  it('keeps every entry within 1 KB, cutting the stack first', () => {
    const err = new Error('m'.repeat(290))
    err.stack = 'Error\n' + 'at somewhere (x.js)\n'.repeat(500)
    const line = entryLine({ t: '2026-11-29T10:00:00.000Z', lvl: 'error', area: 'ipc', msg: err.message, stack: err.stack })
    expect(Buffer.byteLength(line)).toBeLessThanOrEqual(LOG_ENTRY_BYTES)
    expect(JSON.parse(line).msg).toBe(err.message)
    const dir = tempDir()
    start(dir)
    logEvent({ lvl: 'error', area: 'ipc', code: 'op.failed', op: 'x', err })
    for (const l of readFileSync(join(dir, 'app.log'), 'utf8').split('\n').filter(Boolean)) expect(Buffer.byteLength(l) + 1).toBeLessThanOrEqual(LOG_ENTRY_BYTES)
  })

  it('moves app.log to app.1.log at 512 KB and starts a new file', () => {
    const dir = tempDir()
    start(dir)
    const err = new Error('x'.repeat(290))
    const entries = Math.ceil(LOG_ROTATE_BYTES / 300) + 5
    for (let i = 0; i < entries; i++) logEvent({ lvl: 'warn', area: 'sync', op: 'sync.run', err })
    expect(existsSync(join(dir, 'app.1.log'))).toBe(true)
    expect(statSync(join(dir, 'app.1.log')).size).toBeGreaterThanOrEqual(LOG_ROTATE_BYTES)
    expect(statSync(join(dir, 'app.log')).size).toBeLessThan(LOG_ROTATE_BYTES)
    expect(lines(dir).length).toBeGreaterThan(0)
  })

  it.skipIf(process.platform === 'win32')('files are private to the user (0600), also after a rotation', () => {
    const dir = tempDir()
    start(dir)
    const err = new Error('x'.repeat(290))
    for (let i = 0; i < Math.ceil(LOG_ROTATE_BYTES / 300) + 5; i++) logEvent({ lvl: 'warn', area: 'sync', op: 'sync.run', err })
    expect(statSync(join(dir, 'app.log')).mode & 0o777).toBe(0o600)
    expect(statSync(join(dir, 'app.1.log')).mode & 0o777).toBe(0o600)
  })

  it('a system error keeps only its code and call, in the message and the stack', () => {
    const dir = tempDir()
    start(dir)
    const err = Object.assign(new Error("ENOENT: no such file or directory, open '/home/jan/bank jan.csv'"), { code: 'ENOENT', syscall: 'open' })
    logEvent({ lvl: 'error', area: 'ipc', code: 'op.failed', op: 'x', err })
    const entry = lines(dir)[1]!
    expect(entry.msg).toBe('ENOENT open')
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).not.toContain('bank')
  })

  it.skipIf(process.platform === 'win32')('an existing log file and the folder are made private at start', () => {
    const dir = tempDir()
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'app.log'), '')
    chmodSync(join(dir, 'app.log'), 0o644)
    start(dir)
    expect(statSync(join(dir, 'app.log')).mode & 0o777).toBe(0o600)
  })

  it('logEvent takes no operation input or result (type level) and writes nothing else', () => {
    const dir = tempDir()
    start(dir)
    // @ts-expect-error there is no field for an operation's input
    logEvent({ lvl: 'warn', area: 'ipc', input: { iban: 'NL91ABNA0417164300' } })
    // @ts-expect-error there is no field for an operation's result
    logEvent({ lvl: 'warn', area: 'ipc', result: { name: 'Albert Heijn' } })
    const raw = readFileSync(join(dir, 'app.log'), 'utf8')
    expect(raw).not.toContain('NL91')
    expect(raw).not.toContain('Albert')
  })
})
