import React from 'react'
import { View } from 'react-native'
import { PreveletMark } from '../brand/PreveletMark'
import { AppText, Text } from '../ui/Text'
import { FONT, SPACE } from '../../constants/design'
import { CLASSIC, theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

/** The console's one template carries either brand. The theme decides which, as in the app. */
export const ADMIN_BRAND = CLASSIC ? 'Vivora' : 'Prevelet'

/** The logo on the dark ground. Classic has no approved mark in the code base, so its name stands alone. */
export function AdminBrand({ size = 40, stacked, nameHidden }: { size?: number; stacked?: boolean; nameHidden?: boolean }) {
  const showName = !nameHidden || CLASSIC
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: 'center', gap: stacked ? SPACE[1] : SPACE[3] }}>
      {CLASSIC ? null : <PreveletMark size={size} tone="creme" />}
      <View style={{ alignItems: stacked ? 'center' : 'flex-start' }}>
        {showName ? (
          <Text allowFontScaling={false} style={{ fontFamily: FONT.LOGO.medium, fontSize: size * 0.55, color: theme.brand.onInk }}>{ADMIN_BRAND}</Text>
        ) : null}
        <AppText variant="subhead" weight="600" color={theme.brand.tintLift}>{t('adm.brandAdmin')}</AppText>
      </View>
    </View>
  )
}
