import type { TFunction } from 'i18next'
import type { Alert } from '@shared/types'
import { formatDate, type Fmt } from './format'

/** The sentence for a warning, as on the Overview rows and in the warning toast. */
export function alertText(t: TFunction, a: Alert, money: (cents: number, currency?: string) => string, fmt: Fmt): string {
  return a.kind === 'budget'
    ? t(a.level === 'over' ? 'alerts.budgetOver' : 'alerts.budgetNear', { name: a.name, spent: money(a.spentCents), budget: money(a.budgetCents), pct: Math.round((a.spentCents / a.budgetCents) * 100) })
    : t('alerts.balance', { name: a.name, date: formatDate(a.until, fmt), lowest: money(a.lowestCents, a.currency), due: money(a.dueCents, a.currency) })
}
