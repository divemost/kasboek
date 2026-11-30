/**
 * The problem report and the saved log: plain text the person can read before anything leaves the computer.
 * It holds the version, the error, settings as kinds only, the names and sizes of the data files, and the
 * log lines, redacted once more. Kept free of Electron so it can be tested.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { redact } from '@shared/redact'
import { buildDiagnostics } from './diagnostics'

/** Where a person files a problem report (the page of the project's public issues). */
export const ISSUES_NEW_URL = 'https://github.com/divemost/kasboek/issues/new'
/** The whole address, the text typed into it included, stays under this. */
export const ISSUE_URL_MAX = 1500
const APP_LOG_LINES = 200
const STARTUP_LOG_LINES = 200
const HELPER_LOG_LINES = 100
const USER_TEXT_MAX = 1000
const LINE_MAX = 1200
/** A public error code, e.g. AUTH-003. */
export const PUBLIC_CODE_PATTERN = /^[A-Z]{2,4}-\d{3}$/

export type Kind = 'on' | 'off' | 'unknown'
/** What is switched on, never any value: no names, folders, addresses or keys. `openai` stands for the providers that use the OpenAI-compatible format. */
export interface ReportSettings {
  assistant: Kind
  provider: 'anthropic' | 'openai' | 'custom' | 'none' | 'unknown'
  sync: 'off' | 'folder' | 'webdav' | 'unknown'
  twoFactor: Kind
  deviceUnlock: Kind
}

export interface ReportInput {
  dataDir: string
  appVersion: string
  commit: string
  platform: string
  arch: string
  osRelease: string
  language: string
  settings: ReportSettings
  /** The failure that stops the account file from opening, if any (as for the diagnostic text). */
  readFailure: { code: string; seal: string } | null
  /** The public code (AREA-NNN) of the error the person is reporting; none for a general report. */
  code?: string | null
  /** What the person wrote under "What happened?". */
  userText?: string
  now?: Date
}

interface LoggedError {
  t: string
  id: string
  op: string
}

const readLines = (file: string): string[] => {
  try {
    return existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean) : []
  } catch {
    return []
  }
}

const last = <T>(items: T[], count: number): T[] => (Number.isFinite(count) ? items.slice(-count) : items)

const cut = (line: string): string => (line.length > LINE_MAX ? line.slice(0, LINE_MAX) + '…' : line)

const META_FIELDS = ['t', 'lvl', 'area', 'code', 'id', 'op', 'ev', 'v', 'commit', 'os', 'arch', 'lang']
/** The fixed fields hold codes, names and versions: a value with anything else in it is left out. */
const SAFE_META = /^[\w.:+\- ]{1,64}$/
const ISO_TIME = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/
/** Version, commit, system and architecture hold digits that the redaction would take out. */
const PLAIN_META = new Set(['v', 'commit', 'os', 'arch'])

/** A fixed field's value as it may be shown: the right shape and nothing the redaction would change; otherwise ''. */
function metaValue(key: string, value: unknown): string {
  if (typeof value !== 'string' || !SAFE_META.test(value)) return ''
  if (key === 't') return ISO_TIME.test(value) ? value : ''
  return PLAIN_META.has(key) || redact(value, 64) === value ? value : ''
}

/**
 * A line of app.log again through the redaction: only its free-text fields (they were redacted when written), so the time,
 * code and operation stay readable. A line that is not JSON is redacted whole.
 */
function appLine(line: string): string {
  try {
    const entry = JSON.parse(line) as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const key of META_FIELDS) if (metaValue(key, entry[key])) out[key] = entry[key] as string
    for (const key of ['msg', 'stack']) if (typeof entry[key] === 'string') out[key] = redact(entry[key], 2048)
    return cut(JSON.stringify(out))
  } catch {
    return cut(redact(line, LINE_MAX))
  }
}

// The time in front of a line of startup.log ("  1234 ms  ") and of helper.log (RFC 3339) is kept as it is.
const TIME_PREFIX = /^(?:\s*\d+ ms\s+|\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)\s+)/

/** A line of a log that holds raw text (startup.log, helper.log): everything after the time is redacted. */
function rawLine(line: string): string {
  const time = TIME_PREFIX.exec(line)?.[0] ?? ''
  return cut(time + redact(line.slice(time.length), LINE_MAX))
}

export interface LogSection {
  title: string
  lines: string[]
}

/** The log files of the data folder as redacted lines: oldest first. Never install.log. */
export function logSections(dataDir: string, all: boolean): LogSection[] {
  const logs = join(dataDir, 'logs')
  const count = (n: number): number => (all ? Infinity : n)
  const app = [...readLines(join(logs, 'app.1.log')), ...readLines(join(logs, 'app.log'))].map(appLine)
  const startup = [...readLines(join(dataDir, 'startup.prev.log')), ...readLines(join(dataDir, 'startup.log'))].map(rawLine)
  const helper = readLines(join(dataDir, 'updates', 'helper.log')).map(rawLine)
  return [
    { title: 'App log (app.1.log, app.log)', lines: last(app, count(APP_LOG_LINES)) },
    { title: 'Startup log (startup.prev.log, startup.log)', lines: last(startup, count(STARTUP_LOG_LINES)) },
    // The update helper's log is short and always limited, in a saved log too.
    { title: 'Update helper log (updates/helper.log)', lines: last(helper, HELPER_LOG_LINES) }
  ]
}

const sectionText = (s: LogSection): string => [`${s.title}:`, ...(s.lines.length ? s.lines.map((l) => '  ' + l) : ['  (empty)'])].join('\n')

/** All log files in one redacted text, for "Save log…". */
export function buildLogText(input: Pick<ReportInput, 'dataDir' | 'appVersion' | 'commit' | 'platform' | 'arch' | 'osRelease' | 'language'> & { now?: Date }): string {
  return [header(input, input.now ?? new Date()), '', ...logSections(input.dataDir, true).map(sectionText).flatMap((t) => [t, ''])].join('\n').trimEnd() + '\n'
}

/** The most recent log entry with this public code: when it happened, which error and which operation. */
function loggedError(dataDir: string, code: string): LoggedError | null {
  const logs = join(dataDir, 'logs')
  const lines = [...readLines(join(logs, 'app.1.log')), ...readLines(join(logs, 'app.log'))]
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const e = JSON.parse(lines[i]!) as Record<string, unknown>
      if (e['code'] === code) return { t: metaValue('t', e['t']), id: metaValue('id', e['id']), op: metaValue('op', e['op']) }
    } catch {
      // Not a log entry.
    }
  }
  return null
}

const osName = (platform: string, release: string): string => {
  if (platform === 'win32') return Number(release.split('.')[2]) >= 22000 ? 'Windows 11' : 'Windows 10'
  return platform === 'darwin' ? 'macOS' : platform === 'linux' ? 'Linux' : platform
}

type Environment = Pick<ReportInput, 'appVersion' | 'commit' | 'platform' | 'arch' | 'osRelease' | 'language'>

function header(i: Environment, now: Date): string {
  return [
    `Kasboek ${i.appVersion}${i.commit ? ` (${i.commit})` : ''}`,
    `System: ${osName(i.platform, i.osRelease)} (${i.platform} ${i.osRelease}), ${i.arch}`,
    `Language: ${i.language}`,
    `Created: ${now.toISOString()}`
  ].join('\n')
}

/** The whole text of a problem report. Nothing in it is sent anywhere by itself. */
export function buildReport(i: ReportInput): string {
  const now = i.now ?? new Date()
  const code = i.code && PUBLIC_CODE_PATTERN.test(i.code) ? i.code : null
  const logged = code ? loggedError(i.dataDir, code) : null
  const text = redact((i.userText ?? '').trim(), USER_TEXT_MAX)
  const s = i.settings
  const parts = [
    'Problem report',
    '',
    header(i, now),
    '',
    'Error:',
    `  Code: ${code ?? 'none'}`,
    `  Internal code: ${logged?.id || 'unknown'}`,
    `  Time: ${logged?.t || 'unknown'}`,
    `  Operation: ${logged?.op || 'unknown'}`,
    '',
    'What happened (written by the person):',
    text ? text.replace(/^/gm, '  ') : '  (nothing written)',
    '',
    'Settings (kinds only):',
    `  Assistant: ${s.assistant}`,
    `  Assistant provider: ${s.provider}`,
    `  Sync: ${s.sync}`,
    `  Two-step sign-in: ${s.twoFactor}`,
    `  Device unlock: ${s.deviceUnlock}`,
    '',
    buildDiagnostics({ dataDir: i.dataDir, appVersion: i.appVersion, platform: i.platform, arch: i.arch, osRelease: i.osRelease, error: i.readFailure, now }),
    '',
    ...logSections(i.dataDir, false).map(sectionText).flatMap((t) => [t, ''])
  ]
  return parts.join('\n').trimEnd() + '\n'
}

/**
 * The address of the new-issue page of the project, with the form filled in: a short title, the code, version and system, never log
 * lines and never what the person wrote (that stays in the report file). The person adds the saved report and sends it from their own account.
 */
export function buildIssueUrl(i: Pick<ReportInput, 'appVersion' | 'platform' | 'arch' | 'osRelease' | 'code'>): string {
  const code = i.code && PUBLIC_CODE_PATTERN.test(i.code) ? i.code : null
  const os = `${osName(i.platform, i.osRelease)} ${i.arch}`
  const q = new URLSearchParams({
    template: 'problem-report.yml',
    title: `${code ?? 'Problem'} · ${i.appVersion} · ${os}`,
    code: code ?? 'none',
    version: i.appVersion,
    os,
    attach: 'Attach the report file you saved.'
  })
  return `${ISSUES_NEW_URL}?${q.toString().replace(/\+/g, '%20')}`
}
