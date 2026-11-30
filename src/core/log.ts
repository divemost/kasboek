/**
 * The way core code reports a problem for the app log. It takes a code, an operation name and an error
 * and nothing else: never an operation's input or result, a prompt, an answer or the contents of a file.
 * The desktop app installs the log (main/applog.ts); without one (tests) the events are dropped.
 */
export type LogLevel = 'info' | 'warn' | 'error'
export type LogArea = 'ipc' | 'sync' | 'fx' | 'backup' | 'mcp' | 'tray' | 'startup' | 'import' | 'db' | 'auth' | 'alerts' | 'update' | 'update'

export interface LogEventInput {
  lvl: LogLevel
  area: LogArea
  /** The internal error code (like `auth.failed`); the number to quote is looked up from it. */
  code?: string
  /** The operation or step, like `accounts.create` or `sync.start`. */
  op?: string
  err?: unknown
}

let sink: ((event: LogEventInput) => void) | null = null

export function setLogSink(next: ((event: LogEventInput) => void) | null): void {
  sink = next
}

export function logEvent(event: LogEventInput): void {
  try {
    sink?.(event)
  } catch {
    // The log is a convenience; never let it stop the app.
  }
}
