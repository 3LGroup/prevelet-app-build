/**
 * "Mark as done", shared by the landing list and the detail screen. A lab
 * test first says when the next cycle will be due (marking it done starts that
 * cycle); other reminders complete straight away.
 */
import type { Reminder } from '../../types/database'
import { t } from '../../lib/i18n'
import { completeReminder } from '../../lib/reminders/api'
import { nextCycle } from '../../lib/reminders/rules'
import { displayTitle, fullDate } from '../../lib/reminders/format'
import { confirmAction, showError } from './alerts'

export function markReminderDone(r: Reminder, after: (ok: boolean) => void): void {
  const run = async () => {
    const res = await completeReminder(r)
    if (!res.ok) showError('rem.err.update')
    after(res.ok)
  }
  if (r.kind !== 'lab') { void run(); return }
  const next = nextCycle(r, new Date())
  confirmAction({
    title: t('rem.doneConfirmTitle', { test: displayTitle(r) }),
    message: next?.due_at ? t('rem.doneConfirmNext', { date: fullDate(new Date(next.due_at)) }) : t('rem.doneConfirmPlain'),
    confirmLabel: t('rem.markDone'),
    onConfirm: () => { void run() },
  })
}
