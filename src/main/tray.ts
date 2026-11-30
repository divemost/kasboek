/**
 * The tray (menu bar) icon: whether Claude apps can reach Kasboek, a way to stop that, and Quit.
 * The kasboek-mcp helper itself is started and ended by the Claude app; stopping the connection
 * here makes it answer "not available" until it is switched on again.
 */
import { app, Menu, Tray, nativeImage } from 'electron'
import icon from '../../resources/icon.png?asset'
import { getSetting, updateSettings } from '@core/settings'
import { mcpBridgeState } from './mcp/bridge'
import { getPrefs } from './prefs'
import { trayWanted } from '@shared/window-policy'
import { broadcast, db, isUnlocked } from './session'
import { logEvent } from './applog'

type Text = 'open' | 'on' | 'off' | 'locked' | 'used' | 'stop' | 'start' | 'quit' | 'warning1' | 'warnings'
const TEXT: Record<string, Record<Text, string>> = {
  en: { open: 'Open Kasboek', on: 'Claude connection: on', off: 'Claude connection: off', locked: 'Claude connection: Kasboek is locked', used: 'Last used by Claude at {time}', stop: 'Stop Claude connection', start: 'Allow Claude connection', quit: 'Quit Kasboek', warning1: '1 new warning', warnings: '{count} new warnings' },
  nl: { open: 'Kasboek openen', on: 'Verbinding met Claude: aan', off: 'Verbinding met Claude: uit', locked: 'Verbinding met Claude: Kasboek is vergrendeld', used: 'Laatst gebruikt door Claude om {time}', stop: 'Verbinding met Claude stoppen', start: 'Verbinding met Claude toestaan', quit: 'Kasboek afsluiten', warning1: '1 nieuwe waarschuwing', warnings: '{count} nieuwe waarschuwingen' },
  fr: { open: 'Ouvrir Kasboek', on: 'Connexion à Claude : activée', off: 'Connexion à Claude : désactivée', locked: 'Connexion à Claude : Kasboek est verrouillé', used: 'Dernière utilisation par Claude à {time}', stop: 'Arrêter la connexion à Claude', start: 'Autoriser la connexion à Claude', quit: 'Quitter Kasboek', warning1: '1 nouvelle alerte', warnings: '{count} nouvelles alertes' },
  de: { open: 'Kasboek öffnen', on: 'Verbindung zu Claude: an', off: 'Verbindung zu Claude: aus', locked: 'Verbindung zu Claude: Kasboek ist gesperrt', used: 'Zuletzt von Claude genutzt um {time}', stop: 'Verbindung zu Claude beenden', start: 'Verbindung zu Claude erlauben', quit: 'Kasboek beenden', warning1: '1 neue Warnung', warnings: '{count} neue Warnungen' },
  es: { open: 'Abrir Kasboek', on: 'Conexión con Claude: activada', off: 'Conexión con Claude: desactivada', locked: 'Conexión con Claude: Kasboek está bloqueado', used: 'Último uso por Claude a las {time}', stop: 'Detener la conexión con Claude', start: 'Permitir la conexión con Claude', quit: 'Salir de Kasboek', warning1: '1 aviso nuevo', warnings: '{count} avisos nuevos' },
  'pt-PT': { open: 'Abrir o Kasboek', on: 'Ligação ao Claude: ativa', off: 'Ligação ao Claude: desativada', locked: 'Ligação ao Claude: o Kasboek está bloqueado', used: 'Último uso pelo Claude às {time}', stop: 'Parar a ligação ao Claude', start: 'Permitir a ligação ao Claude', quit: 'Sair do Kasboek', warning1: '1 aviso novo', warnings: '{count} avisos novos' },
  'pt-BR': { open: 'Abrir o Kasboek', on: 'Conexão com o Claude: ativa', off: 'Conexão com o Claude: desativada', locked: 'Conexão com o Claude: o Kasboek está bloqueado', used: 'Último uso pelo Claude às {time}', stop: 'Parar a conexão com o Claude', start: 'Permitir a conexão com o Claude', quit: 'Sair do Kasboek', warning1: '1 aviso novo', warnings: '{count} avisos novos' }
}

function text(key: Text): string {
  const lang = getPrefs().language
  return (TEXT[lang] ?? TEXT[lang.split('-')[0]!] ?? TEXT['en']!)[key]
}

let tray: Tray | null = null
let shownKey = ''
let menu: Menu | null = null

/** New warnings (see main/notices.ts), shown as a line under Open and in the tooltip. */
let newWarnings = 0

let startedInTray = false
let shuttingDown = false
let openWindow: () => void = () => {}
/** Some Linux desktops have no tray: asking again every few seconds would only repeat the warning. */
let unavailable = false

/** Called once at start: whether a Claude app started Kasboek in the tray, and how to open the window. */
export function initTray(o: { startedInTray: boolean; open: () => void }): void {
  startedInTray = o.startedInTray
  openWindow = o.open
  syncTray()
}

/** Whether a tray icon exists now (the window may only hide into it when it does). */
export function hasTray(): boolean {
  return tray !== null
}

/** Kasboek is quitting: the icon is removed and not shown again. */
export function stopTray(): void {
  shuttingDown = true
  destroyTray()
}

/** Shows the icon when the person keeps Kasboek in the tray or a Claude app started it there; hides it otherwise. */
export function syncTray(): void {
  if (trayWanted({ keepInTray: getPrefs().keepInTray, startedInTray, shuttingDown })) createTray()
  else destroyTray()
}

function setMcp(enabled: boolean): void {
  if (!isUnlocked()) return
  updateSettings(db(), { mcpEnabled: enabled })
  broadcast({ type: 'settings.changed' })
  refreshTray()
}

const warningsText = (count: number): string => (count === 1 ? text('warning1') : text('warnings').replace('{count}', String(count)))

export function setTrayWarnings(count: number): void {
  if (count === newWarnings) return
  newWarnings = count
  refreshTray()
}

/** Rebuilds the menu when what it shows has changed. Cheap to call often. */
export function refreshTray(): void {
  if (!tray) return
  const unlocked = isUnlocked()
  const enabled = unlocked && getSetting(db(), 'mcpEnabled')
  const { running, lastUsed } = mcpBridgeState()
  const time = lastUsed ? new Date(lastUsed).toLocaleTimeString(getPrefs().language, { hour: '2-digit', minute: '2-digit' }) : ''
  const warnings = unlocked ? newWarnings : 0
  const key = JSON.stringify([unlocked, enabled, running, time, getPrefs().language, warnings])
  if (key === shownKey) return
  shownKey = key
  const status = !unlocked ? text('locked') : enabled ? text('on') : text('off')
  tray.setToolTip(`Kasboek · ${status}${warnings > 0 ? ` · ${warningsText(warnings)}` : ''}`)
  menu = Menu.buildFromTemplate([
      { label: text('open'), click: openWindow },
      ...(warnings > 0
        ? [{ label: warningsText(warnings), click: () => { openWindow(); broadcast({ type: 'notices.show' }) } }]
        : []),
      { type: 'separator' },
      { label: status, enabled: false },
      ...(time && enabled ? [{ label: text('used').replace('{time}', time), enabled: false }] : []),
      ...(unlocked ? [enabled ? { label: text('stop'), click: () => setMcp(false) } : { label: text('start'), click: () => setMcp(true) }] : []),
      { type: 'separator' },
      { label: text('quit'), click: () => app.quit() }
    ])
  tray.setContextMenu(menu)
}

function createTray(): void {
  if (tray || unavailable) return
  const size = process.platform === 'darwin' ? 18 : 16
  try {
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: size, height: size }))
  } catch (err) {
    // Some Linux desktops have no tray: the app works without it.
    unavailable = true
    logEvent({ lvl: 'warn', area: 'tray', op: 'tray.create', err })
    return
  }
  // Windows and Linux: a click opens the window; the menu is on right-click (and on macOS on click).
  tray.on('click', () => {
    if (process.platform !== 'darwin') openWindow()
  })
  refreshTray()
  // Development builds: lets end-to-end tests read and click the menu.
  if (!app.isPackaged)
    (globalThis as Record<string, unknown>)['__kasboekTray'] = {
      labels: () => menu?.items.map((i) => i.label) ?? [],
      click: (label: string) => menu?.items.find((i) => i.label === label)?.click()
    }
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
  shownKey = ''
  menu = null
}
