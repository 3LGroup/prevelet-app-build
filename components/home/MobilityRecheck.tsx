/**
 * Founder's addendum A1, item 13 (6 Dec 2026): the old "I need assistance getting around" answer
 * (now `assisted_legacy`) is never read as a wheelchair, and the person is asked to choose again.
 * The Individual's Home opens the My Health Profile mobility question once per launch until they
 * pick one of the four choices; closing it only hides it until the next launch. Same question,
 * choices and save as the profile row, so no new wording.
 */
import React, { useEffect, useState } from 'react'
import { ChoiceDialog } from '../account/ChoiceDialog'
import { useAuthStore } from '../../stores/authStore'
import { savePatient } from '../../lib/account/save'
import { mobilityChoices, mobilityChosen } from '../../lib/account/options'
import { t } from '../../lib/i18n'
import type { MobilityStatus } from '../../types/database'

let askedThisLaunch = false

export function MobilityRecheck({ paused = false }: { paused?: boolean }) {
  const status = useAuthStore((s) => s.patient?.mobility_status)
  const [open, setOpen] = useState(false)
  const needed = status === 'assisted_legacy'

  useEffect(() => {
    if (!needed || paused || askedThisLaunch) return
    // After Home has settled, never over the launch screen.
    const id = setTimeout(() => { askedThisLaunch = true; setOpen(true) }, 1500)
    return () => clearTimeout(id)
  }, [needed, paused])

  return (
    <ChoiceDialog<MobilityStatus>
      open={open && needed}
      title={t('acct.mobilityQuestion')}
      options={mobilityChoices()}
      value={mobilityChosen(status)}
      onClose={() => setOpen(false)}
      onSave={(v) => savePatient({ mobility_status: v }, { recalcTier: true, quiet: true })}
    />
  )
}
