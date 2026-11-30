/**
 * Takes anything personal out of a text before it goes into the log or a report. This is a safety net,
 * not the main protection: the log only ever receives error codes, operation names and error messages.
 * The same rules are in the Finora app; tests/redaction-cases.test.ts and src/shared/redaction-cases.json
 * keep them the same.
 */

const CURRENCY_WORD = String.raw`(?:EUR|USD|GBP|euros?)(?![A-Za-z])`
const AMOUNT_BEFORE = String.raw`(?:[€$£¥]|\b${CURRENCY_WORD})\s?\d+(?:[.,]\d+)*`
const AMOUNT_AFTER = String.raw`\d+(?:[.,]\d+)*\s?(?:[€$£¥]|${CURRENCY_WORD})`
const FILE_EXTENSIONS = 'csv|xlsx?|pdf|json|kasboek|ofx|qif|xml|txt|mt940|sta|camt|db|log|zip|bak'
// Folders that sit directly in a home folder: the user's name is the part in front of them.
const HOME_CHILDREN = String.raw`(?:AppData|Documents|Desktop|Downloads|OneDrive[^\\/]*|Library|Pictures|Music|Videos|\.config|\.local|\.cache)`
// A path: a start, folders (a name may hold up to four words), and a last part that is a file or a folder.
const WORD = String.raw`[^\\/\s:*?"<>|;,()]`
const NAME = String.raw`${WORD}+(?: ${WORD}+){0,3}`
const PATH_START = String.raw`(?:[A-Za-z]:[\\/]|\\\\${WORD}+[\\/]|~[\\/]|[\\/](?:media|run|Volumes|var|mnt|opt|tmp|usr|etc|home|Users|app|srv)[\\/])`
const END = String.raw`(?=$|[\s:,;)\]'"])`

/** The home folder(s) of this computer as written in messages, set once at start (see setHomeFolders). */
let homeRule: RegExp | null = null
let nameRule: RegExp | null = null

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Tells `redact` the real home folder(s) and user name of this computer, so they are removed whatever
 * they look like (spaces, other slashes, %20, file:///). Without it only the pattern rules apply.
 */
export function setHomeFolders(homes: ReadonlyArray<string | undefined>): void {
  const variants = new Set<string>()
  const names = new Set<string>()
  for (const home of homes) {
    const clean = (home ?? '').replace(/[\\/]+$/, '')
    if (clean.length < 4) continue
    const forward = clean.replace(/\\/g, '/')
    for (const v of [clean, forward, forward.replace(/\//g, '\\')]) {
      variants.add(v)
      variants.add(v.replace(/ /g, '%20'))
      variants.add(encodeURI(v))
    }
    const name = forward.split('/').pop() ?? ''
    if (name.length >= 3) names.add(name)
  }
  const list = (set: Set<string>): string => [...set].sort((a, b) => b.length - a.length).map(escape).join('|')
  homeRule = variants.size ? new RegExp(list(variants), 'gi') : null
  nameRule = names.size ? new RegExp(String.raw`(?<!\w)(?:${list(names)})(?!\w)`, 'gi') : null
}

/** A number written in groups ("123 456", "12.34.56.789") is a number when it has 6 or more digits. */
const groupedDigits = (m: string): string => (m.replace(/\D/g, '').length >= 6 ? '[number]' : m)

const RULES: ReadonlyArray<readonly [RegExp, string | ((match: string) => string)]> = [
  // Text between quotes (a name, a description, a file name with spaces; an apostrophe inside is part of it).
  [/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`|(?<!\w)'(?:[^'\n]|'(?=\w))*'(?!\w)/g, '[text]'],
  // A quote that is never closed: the rest of the line goes.
  [/(?<!\w)['"“`][^\n]*/g, '[text]'],
  // An address: only the kind of address stays, never the host, the login or the path.
  [/\b([a-z][a-z0-9+.-]*):\/\/\S+/gi, '$1://[host]'],
  // Home folders: C:\Users\Name, /Users/name, /home/name (a name with spaces up to a known folder, else up to a space).
  [new RegExp(String.raw`(?:[A-Za-z]:|[\\/]var)?[\\/](?:Users|home)[\\/](?:[^\\/\n]+?(?=[\\/]${HOME_CHILDREN})|[^\\/\s]+)`, 'gi'), '~'],
  // Paths: the folders go, a file keeps its extension.
  [new RegExp(String.raw`${PATH_START}(?:${NAME}[\\/])*(?:(?:${WORD}+ ){0,3}${WORD}*(\.[A-Za-z0-9]{1,8})${END}|${WORD}+)`, 'g'), '[file]$1'],
  // Bare file names with a usual extension.
  [new RegExp(String.raw`\b[\w-]+(?:[._-][\w-]+)*(\.(?:${FILE_EXTENSIONS}))\b`, 'gi'), '[file]$1'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  // The word after "password:", "wachtwoord is", "pin =" and the like, in the languages of the app.
  [/(?<!\p{L})(password|wachtwoord|passwort|mot de passe|contraseña|senha|pin)(?!\p{L})(\s*[:=]\s*|\s+is\s+)\S+/giu, '$1$2[secret]'],
  // Keys, tokens and other long strings of letters and digits.
  [/\bsk-[A-Za-z0-9_-]{8,}/g, '[secret]'],
  [/\bBearer\s+\S+/gi, '[secret]'],
  [/\b[A-Z2-7]{4}(?:-[A-Z2-7]{4}){3,}\b/gi, '[secret]'],
  [/\b[A-Z2-7]{16,}\b/g, '[secret]'],
  [/\b[0-9a-f]{20,}\b/gi, '[secret]'],
  [/(?<![A-Za-z0-9+/])(?=[A-Za-z+/]*\d)[A-Za-z0-9+/]{20,}={0,2}/g, '[secret]'],
  // An IBAN in any case: groups of four, so the words after it stay.
  [new RegExp(String.raw`\b[A-Z]{2}[ .-]?\d{2}[ .-]?[A-Z0-9]{4}(?:[ .-]?(?=[A-Z0-9]{0,3}\d)[A-Z0-9]{4}){1,6}(?:[ .-]?(?=[A-Z0-9]{0,2}\d)[A-Z0-9]{1,3})?(?![A-Za-z0-9])`, 'gi'), '[iban]'],
  // Card and account numbers (also in groups), then amounts, then any run of 4 or more digits.
  [/\d(?:[ -]?\d){12,}/g, '[number]'],
  [new RegExp(String.raw`${AMOUNT_BEFORE}|${AMOUNT_AFTER}|(?<![\d.,])\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?(?!\d)|(?<![\d.])\d+[.,]\d{2}(?!\d|[.,]\d)`, 'gi'), '[n]'],
  [/\d{4,}/g, '[n]'],
  [/(?<![\d.,])\d{1,4}(?:[ .]\d{1,4})+(?!\d)/g, groupedDigits]
]

/** The most text that is looked at: a longer text is cut first so a huge stack can't slow the log down. */
const LOOK_AT = 64 * 1024

/** `text` without personal data, cut to `max` characters (300 for a message, 2048 for a stack). */
export function redact(text: string, max = 300): string {
  let out = text.slice(0, LOOK_AT)
  if (homeRule) out = out.replace(homeRule, '~')
  if (nameRule) out = out.replace(nameRule, '[user]')
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement as string)
  return out.slice(0, max)
}
