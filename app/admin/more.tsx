import React from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { AdminPage } from '../../components/admin/AdminShell'
import { Panel } from '../../components/admin/ui'
import { AppText } from '../../components/ui/Text'
import { ForwardChevron } from '../../components/ui/DirectionalIcon'
import { iOS } from '../../components/ui/ios'
import { SPACE, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

const ROWS = [
  { path: '/admin/records', label: 'adm.navRecords', icon: 'document-text-outline' },
  { path: '/admin/consents', label: 'adm.navConsents', icon: 'shield-outline' },
  { path: '/admin/system', label: 'adm.navSystemHealth', icon: 'pulse-outline' },
  { path: '/admin/audit', label: 'adm.navAudit', icon: 'list-outline' },
] as const

/** A phone has room for five tabs: the other sections open from here. */
export default function AdminMore() {
  return (
    <AdminPage title={t('adm.navMore')}>
      <Panel style={{ paddingVertical: SPACE[1] }}>
        {ROWS.map((row, i) => (
          <Pressable
            key={row.path}
            onPress={() => router.navigate(row.path as never)}
            accessibilityRole="link"
            style={{
              minHeight: TOUCH.min + 8, flexDirection: 'row', alignItems: 'center', gap: SPACE[3],
              borderTopWidth: i === 0 ? 0 : 1, borderTopColor: iOS.separator as string,
            }}
          >
            <Ionicons name={row.icon} size={22} color={theme.brand.tintText} />
            <View style={{ flex: 1 }}><AppText>{t(row.label)}</AppText></View>
            <ForwardChevron size={18} color={theme.text.secondaryStrong} />
          </Pressable>
        ))}
      </Panel>
    </AdminPage>
  )
}
