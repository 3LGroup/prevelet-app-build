/** Kind, specific wording for a failed Records action — never a raw error. */
import { t } from '../i18n'
import { RecordsError } from './files'

const KEY: Record<RecordsError['code'], string> = {
  tooLarge: 'rec.errTooLarge',
  read: 'rec.errRead',
  upload: 'rec.errUpload',
  save: 'rec.saveFailed',
  permission: 'rec.errPermission',
  unsupported: 'rec.errUnsupported',
}

export function recordsErrorText(e: unknown): string {
  if (e instanceof RecordsError) return t(KEY[e.code])
  return t('rec.saveFailed')
}
