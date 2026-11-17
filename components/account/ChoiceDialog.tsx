/**
 * Pick one value in a dialog, then Save — for Profile rows like Gender,
 * Mobility or Activity level.
 */
import React, { useEffect, useState } from 'react'
import { EditDialog } from './EditDialog'
import { ChoiceList } from './ChoiceList'
import { t } from '../../lib/i18n'
import type { Choice } from '../../lib/account/options'

export function ChoiceDialog<V extends string>({
  open, title, description, options, value, onClose, onSave, required = true,
}: {
  open: boolean
  title: string
  description?: string
  options: Choice<V>[]
  value: V | null | undefined
  onClose: () => void
  /** Return true when saved. */
  onSave: (value: V) => Promise<boolean>
  required?: boolean
}) {
  const [draft, setDraft] = useState<V | null>(value ?? null)
  useEffect(() => { if (open) setDraft(value ?? null) }, [open, value])

  return (
    <EditDialog
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      saveDisabled={required && !draft}
      onSave={async () => {
        if (!draft) return t('acct.chooseOne')
        if (draft === value) return null
        return (await onSave(draft)) ? null : t('acct.saveFailedBody')
      }}
    >
      <ChoiceList options={options} value={draft} onChange={setDraft} />
    </EditDialog>
  )
}

export default ChoiceDialog
