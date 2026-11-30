import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openDatabase } from '@core/database'
import { setLogSink, type LogEventInput } from '@core/log'

// All data here is invented.
const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('electron', () => ({
  net: { fetch: vi.fn() },
  app: { getPath: () => '', getName: () => 'Kasboek', isPackaged: false },
  BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => undefined },
  dialog: {},
  ipcMain: { handle: vi.fn() },
  shell: {},
  powerMonitor: { on: vi.fn() }
}))
vi.mock('../src/main/tray', () => ({ syncTray: vi.fn() }))
vi.mock('../src/main/splash', () => ({ splashStep: vi.fn() }))
vi.mock('../src/main/session', () => ({
  db: () => state.db,
  isUnlocked: () => true,
  whenSessionReady: () => Promise.resolve(),
  broadcast: vi.fn(),
  onLock: vi.fn(),
  status: vi.fn()
}))

afterEach(() => setLogSink(null))

describe('a failed operation in the log', () => {
  it('is logged with its code and name, and never with what was sent to it', async () => {
    state.db = openDatabase(join(mkdtempSync(join(tmpdir(), 'kb-log-')), 'k.db'), randomBytes(32).toString('hex'))
    const events: LogEventInput[] = []
    setLogSink((e) => events.push(e))
    const { dispatch } = await import('../src/main/ipc')
    const sessionId = randomUUID()
    // A statement that is not there: the operation refuses with its own code.
    const result = await dispatch('import.pdfAssist', { sessionId, consent: true }, 'user')
    expect(result.ok).toBe(false)
    const logged = events.find((e) => e.area === 'ipc')
    expect(logged).toMatchObject({ lvl: 'warn', area: 'ipc', op: 'import.pdfAssist' })
    expect(logged?.code).toBeTruthy()
    expect(JSON.stringify(events)).not.toContain(sessionId)
    expect(Object.keys(logged!).sort()).toEqual(['area', 'code', 'lvl', 'op'])
  })
})
