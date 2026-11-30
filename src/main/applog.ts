import { appendFileSync, chmodSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setLogSink, type LogEventInput } from '@core/log'
import { publicCode } from '@shared/error-codes'
import { redact, setHomeFolders } from '@shared/redact'
import { rotateLog } from './startup-plan'

export { logEvent } from '@core/log'
export type { LogEventInput } from '@core/log'

/** A file is moved to app.1.log when it reaches this size, so the two files together stay under 1 MB. */
export const LOG_ROTATE_BYTES = 512 * 1024
/** One entry (one line) never gets longer than this. */
export const LOG_ENTRY_BYTES = 1024
const MESSAGE_CHARS = 300
const STACK_CHARS = 2048

export interface AppLogOptions {
  /** The folder for app.log and app.1.log (made when missing). */
  dir: string
  version: string
  commit: string
  os: string
  arch: string
  lang: string
  /** Home folders to take out of messages besides this computer's own (Electron's `home` path). */
  homes?: string[]
  /** Also print to the console (a development run). */
  echo?: boolean
  now?: () => Date
}

/** The fields of one log line; empty ones are left out. */
type Entry = Record<string, string | undefined>

/** For a Node system error (ENOENT, EACCES, …) only "CODE syscall": its message names files. */
function systemErrorText(err: Error): string | null {
  const { code, syscall } = err as { code?: unknown; syscall?: unknown }
  return typeof code === 'string' && typeof syscall === 'string' && /^[A-Z0-9_]+$/.test(code) ? `${code} ${syscall}` : null
}

const byteLength = (text: string): number => Buffer.byteLength(text)

/** The line for an entry, cut down (stack first, then message) until it fits in one entry. */
export function entryLine(entry: Entry): string {
  const e = { ...entry }
  let line = JSON.stringify(e)
  while (byteLength(line) + 1 > LOG_ENTRY_BYTES && (e.stack || e.msg)) {
    const key = e.stack ? 'stack' : 'msg'
    const value = e[key]!
    e[key] = value.length <= 16 ? undefined : value.slice(0, Math.floor(value.length / 2))
    line = JSON.stringify(e)
  }
  return line + '\n'
}

export interface AppLog {
  event(event: LogEventInput): void
}

/** Opens the log: writes the session-start line and makes `logEvent` write here. Never throws. */
export function startAppLog(options: AppLogOptions): AppLog {
  const file = join(options.dir, 'app.log')
  const prev = join(options.dir, 'app.1.log')
  const now = options.now ?? (() => new Date())
  let size = 0
  let usable = true
  setHomeFolders([...(options.homes ?? []), homedir(), process.env['USERPROFILE'], process.env['HOME']])
  try {
    mkdirSync(options.dir, { recursive: true, mode: 0o700 })
    if (existsSync(file) && process.platform !== 'win32') chmodSync(file, 0o600)
    size = existsSync(file) ? statSync(file).size : 0
  } catch {
    usable = false
  }

  const write = (line: string): void => {
    if (!usable) return
    try {
      if (size >= LOG_ROTATE_BYTES) {
        rotateLog({ exists: existsSync, rename: renameSync, write: (f, text) => writeFileSync(f, text, { mode: 0o600 }) }, file, prev)
        size = existsSync(file) ? statSync(file).size : 0
        // The old file could not be moved away: stop for this session rather than let it grow.
        if (size >= LOG_ROTATE_BYTES) usable = false
      }
      if (!usable) return
      appendFileSync(file, line, { mode: 0o600 })
      size += byteLength(line)
    } catch {
      // The log is a convenience.
    }
  }

  const log: AppLog = {
    event({ lvl, area, code, op, err }) {
      const entry: Entry = { t: now().toISOString(), lvl, area }
      if (code) {
        entry.code = publicCode(code)
        entry.id = code.slice(0, 64)
      }
      if (op) entry.op = op.slice(0, 64)
      if (err !== undefined) {
        const message = err instanceof Error ? (systemErrorText(err) ?? err.message) : String(err)
        entry.msg = redact(message, MESSAGE_CHARS)
        // A system error's own message holds a file path: only its code and call are kept.
        if (lvl === 'error' && err instanceof Error && err.stack) entry.stack = redact(err.stack.replace(err.message, message), STACK_CHARS)
      }
      write(entryLine(entry))
      if (options.echo) (lvl === 'error' ? console.error : lvl === 'warn' ? console.warn : console.log)(`[${area}${op ? ' ' + op : ''}]`, err ?? code ?? '')
    }
  }

  write(entryLine({ t: now().toISOString(), lvl: 'info', ev: 'start', v: options.version, commit: options.commit, os: options.os, arch: options.arch, lang: options.lang }))
  setLogSink((event) => log.event(event))
  return log
}
