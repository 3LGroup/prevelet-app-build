import React, { useEffect } from 'react'
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { router, useGlobalSearchParams, usePathname } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AppText } from '../ui/Text'
import { iOS } from '../ui/ios'
import { GRADIENT, RADIUS, SPACE, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { fmtClock } from '../../lib/admin/format'
import { useAdminSignOut, useDemoViewer } from './AdminContext'
import { ADMIN_BRAND, AdminBrand } from './AdminBrand'
import { IncludeTestSwitch, hoverable, useAdminLayout } from './ui'

type IconName = keyof typeof Ionicons.glyphMap

interface Section {
  key: string
  path: string
  filter?: string
  label: string
  icon: IconName
  iconOn: IconName
}

const OVERVIEW: Section = { key: 'overview', path: '/admin', label: 'adm.navOverview', icon: 'grid-outline', iconOn: 'grid' }
const ALERTS: Section = { key: 'alerts', path: '/admin/alerts', label: 'adm.navAlerts', icon: 'notifications-outline', iconOn: 'notifications' }
const DEVICES: Section = { key: 'devices', path: '/admin/monitoring', label: 'adm.navMonitoring', icon: 'watch-outline', iconOn: 'watch' }
const RECORDS: Section = { key: 'records', path: '/admin/records', label: 'adm.navRecords', icon: 'document-text-outline', iconOn: 'document-text' }
const CONSENTS: Section = { key: 'consents', path: '/admin/consents', label: 'adm.navConsents', icon: 'shield-outline', iconOn: 'shield' }
const SYSTEM: Section = { key: 'system', path: '/admin/system', label: 'adm.navSystemHealth', icon: 'pulse-outline', iconOn: 'pulse' }
const AUDIT: Section = { key: 'audit', path: '/admin/audit', label: 'adm.navAudit', icon: 'list-outline', iconOn: 'list' }

const GROUPS: { label: string | null; items: Section[] }[] = [
  { label: null, items: [OVERVIEW] },
  {
    label: 'adm.groupPeople',
    items: [
      { key: 'individuals', path: '/admin/people', filter: 'individuals', label: 'adm.navIndividuals', icon: 'person-outline', iconOn: 'person' },
      { key: 'caregivers', path: '/admin/people', filter: 'caregivers', label: 'adm.navCaregivers', icon: 'heart-outline', iconOn: 'heart' },
      { key: 'accounts', path: '/admin/people', filter: 'all', label: 'adm.navAccounts', icon: 'people-outline', iconOn: 'people' },
    ],
  },
  { label: 'adm.groupClinical', items: [ALERTS, RECORDS, DEVICES] },
  { label: 'adm.groupCompliance', items: [CONSENTS] },
  { label: 'adm.groupSystem', items: [SYSTEM, AUDIT] },
]

const TABS: Section[] = [
  OVERVIEW,
  { key: 'people', path: '/admin/people', label: 'adm.navPeople', icon: 'people-outline', iconOn: 'people' },
  ALERTS,
  DEVICES,
  { key: 'more', path: '/admin/more', label: 'adm.navMore', icon: 'ellipsis-horizontal-circle-outline', iconOn: 'ellipsis-horizontal-circle' },
]

const SEPARATOR = iOS.separator as string
const MORE_PATHS = ['/admin/more', RECORDS.path, CONSENTS.path, SYSTEM.path, AUDIT.path]

const open = (section: Section) => router.navigate({ pathname: section.path, params: section.filter ? { filter: section.filter } : undefined } as never)

function useActiveSection() {
  const pathname = usePathname().replace(/\/$/, '') || '/'
  const { filter } = useGlobalSearchParams<{ filter?: string }>()
  return (section: Section) => {
    if (section.key === 'overview') return pathname === '/admin'
    if (section.key === 'more') return MORE_PATHS.some((p) => pathname.startsWith(p))
    if (section.key === 'accounts') return pathname.startsWith(section.path) && filter !== 'individuals' && filter !== 'caregivers'
    if (section.filter) return pathname.startsWith(section.path) && filter === section.filter
    if (section.key === 'alerts') return pathname.startsWith(section.path) || pathname.startsWith('/admin/safety')
    return pathname.startsWith(section.path)
  }
}

function RailItem({ section, active, layout }: { section: Section; active: boolean; layout: 'sidebar' | 'rail' }) {
  const color = active ? theme.brand.onInk : theme.brand.onInkDim
  const tall = layout === 'rail'
  return (
    <Pressable
      onPress={() => open(section)}
      accessibilityRole="link"
      accessibilityState={{ selected: active }}
      aria-current={active ? 'page' : undefined}
      style={hoverable(
        [
          {
            minHeight: tall ? 64 : TOUCH.min, flexDirection: tall ? 'column' : 'row', alignItems: 'center',
            justifyContent: tall ? 'center' : 'flex-start', gap: tall ? 2 : SPACE[3],
            paddingHorizontal: tall ? 2 : SPACE[3], paddingVertical: tall ? SPACE[1] : 0, borderRadius: RADIUS.inner,
          },
          active && { backgroundColor: theme.brand.inkRaised },
        ],
        { backgroundColor: theme.brand.inkRaised },
      )}
    >
      {active ? <View style={styles.activeBar} /> : null}
      <Ionicons name={active ? section.iconOn : section.icon} size={22} color={active ? theme.brand.tintLift : color} />
      <AppText variant="subhead" numberOfLines={tall ? 2 : 1} weight={active ? '600' : '400'} color={color} center={tall} style={{ flexShrink: 1 }}>{t(section.label)}</AppText>
    </Pressable>
  )
}

function TabItem({ section, active }: { section: Section; active: boolean }) {
  const color = active ? theme.brand.tintText : theme.text.secondaryStrong
  return (
    <Pressable
      onPress={() => open(section)}
      accessibilityRole="link"
      accessibilityState={{ selected: active }}
      aria-current={active ? 'page' : undefined}
      style={{ flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 }}
    >
      <Ionicons name={active ? section.iconOn : section.icon} size={22} color={color} />
      <AppText variant="subhead" numberOfLines={1} weight={active ? '600' : '400'} color={color} center>{t(section.label)}</AppText>
    </Pressable>
  )
}

function SignOutButton({ compact }: { compact?: boolean }) {
  const signOut = useAdminSignOut()
  return (
    <Pressable
      onPress={signOut}
      accessibilityRole="button"
      accessibilityLabel={t('adm.signOut')}
      style={compact
        ? { minHeight: TOUCH.min, minWidth: TOUCH.min, alignItems: 'center', justifyContent: 'center' }
        : { minHeight: TOUCH.min, paddingHorizontal: SPACE[4], borderRadius: RADIUS.capsule, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: SEPARATOR }}
    >
      {compact
        ? <Ionicons name="log-out-outline" size={22} color={theme.text.secondaryStrong} />
        : <AppText variant="subhead" weight="500">{t('adm.signOut')}</AppText>}
    </Pressable>
  )
}

/** Which data this is, always on screen: the portal only reads, and the demo only sees test accounts. */
function DataLine() {
  const demo = useDemoViewer()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE[2], flexShrink: 1, flexWrap: 'wrap' }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.brand.tint }} />
      <AppText variant="subhead" weight="600">{demo ? t('adm.envDemo') : t('adm.envLive')}</AppText>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.envReadOnly')}</AppText>
    </View>
  )
}

function TopBar() {
  const demo = useDemoViewer()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.topBar, { paddingTop: Math.max(insets.top, SPACE[2]) }]}>
      <DataLine />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE[2] }}>
          <View style={styles.avatar}><Ionicons name="person" size={16} color={theme.brand.onInk} /></View>
          <AppText variant="subhead" weight="500">{demo ? t('adm.whoDemo') : t('adm.whoAdmin')}</AppText>
        </View>
        <SignOutButton />
      </View>
    </View>
  )
}

/** The frame round every section. The content scrolls; the navigation stays put. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const isActive = useActiveSection()
  const { nav } = useAdminLayout()
  const insets = useSafeAreaInsets()

  return (
    <View style={{ flex: 1, flexDirection: nav === 'tabs' ? 'column' : 'row', backgroundColor: iOS.groupedBg as string }}>
      {nav !== 'tabs' ? (
        <View role="navigation" aria-label={t('adm.navLabel')} style={{ width: nav === 'sidebar' ? 264 : 104, backgroundColor: theme.brand.ink }}>
          <ScrollView
            contentContainerStyle={{ paddingTop: Math.max(insets.top, SPACE[4]), paddingBottom: Math.max(insets.bottom, SPACE[4]), paddingHorizontal: nav === 'sidebar' ? SPACE[3] : SPACE[1], gap: SPACE[1] }}
          >
            <View style={{ paddingHorizontal: nav === 'sidebar' ? SPACE[2] : 0, paddingBottom: SPACE[4] }}>
              <AdminBrand size={nav === 'sidebar' ? 40 : 36} stacked={nav === 'rail'} nameHidden={nav === 'rail'} />
            </View>
            {GROUPS.map((group) => (
              <View key={group.label ?? 'top'} style={{ gap: SPACE[1], marginTop: group.label ? SPACE[3] : 0 }}>
                {group.label && nav === 'sidebar' ? (
                  <AppText variant="subhead" color={theme.brand.onInkDim} style={styles.groupLabel}>{t(group.label)}</AppText>
                ) : null}
                {group.items.map((s) => <RailItem key={s.key} section={s} active={isActive(s)} layout={nav} />)}
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <LinearGradient
          colors={GRADIENT.screen as unknown as [string, string, string]}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {nav !== 'tabs' ? <TopBar /> : null}
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
      </View>
      {nav === 'tabs' ? (
        <View role="navigation" aria-label={t('adm.navLabel')} style={[styles.tabs, { paddingBottom: insets.bottom }]}>
          {TABS.map((s) => <TabItem key={s.key} section={s} active={isActive(s)} />)}
        </View>
      ) : null}
    </View>
  )
}

/** A section's title, refresh control and scrolling content. */
export function AdminPage({ title, subtitle, updatedAt, loading, onRefresh, children }: {
  title: string
  subtitle?: string
  updatedAt?: Date | null
  loading?: boolean
  onRefresh?: () => void
  children: React.ReactNode
}) {
  const { nav } = useAdminLayout()
  const insets = useSafeAreaInsets()
  const demo = useDemoViewer()
  const phone = nav === 'tabs'

  useEffect(() => {
    if (Platform.OS === 'web') document.title = `${title} · ${t('adm.title', { brand: ADMIN_BRAND })}`
  }, [title])

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: SPACE[6], alignItems: 'center' }}
      refreshControl={onRefresh ? <RefreshControl refreshing={false} onRefresh={onRefresh} /> : undefined}
    >
      <View
        style={{
          width: '100%', maxWidth: 1360, gap: SPACE[4],
          paddingTop: phone ? Math.max(insets.top, SPACE[3]) : SPACE[5],
          paddingStart: phone ? Math.max(insets.left, SPACE[4]) : SPACE[6],
          paddingEnd: phone ? Math.max(insets.right, SPACE[4]) : SPACE[6],
        }}
      >
        {phone ? <DataLine /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: SPACE[2], flexWrap: 'wrap', paddingBottom: SPACE[4], borderBottomWidth: 1, borderBottomColor: SEPARATOR }}>
          <View style={{ flexShrink: 1, gap: SPACE[1] }}>
            <AppText variant="title1" weight="700" accessibilityRole="header" color={theme.brand.ink}>{title}</AppText>
            {subtitle ? <AppText color={theme.text.secondaryStrong}>{subtitle}</AppText> : null}
          </View>
          <View style={{ maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACE[2] }}>
            <IncludeTestSwitch />
            {updatedAt ? <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.updatedAt', { time: fmtClock(updatedAt) })}</AppText> : null}
            {onRefresh ? (
              <Pressable
                onPress={onRefresh}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel={t('adm.refresh')}
                aria-busy={!!loading}
                style={{ width: TOUCH.min, height: TOUCH.min, alignItems: 'center', justifyContent: 'center', opacity: loading ? 0.5 : 1 }}
              >
                <Ionicons name="refresh" size={22} color={iOS.link as string} />
              </Pressable>
            ) : null}
            {phone ? <SignOutButton compact /> : null}
          </View>
        </View>
        {demo ? (
          <View style={{ padding: SPACE[3], borderRadius: RADIUS.inner, backgroundColor: theme.brand.tintPale }}>
            <AppText variant="subhead" weight="600" color={theme.brand.ink}>{t('adm.demoBanner')}</AppText>
          </View>
        ) : null}
        {children}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  groupLabel: { paddingHorizontal: SPACE[3], paddingTop: SPACE[1], letterSpacing: 0.5 },
  activeBar: { position: 'absolute', start: 0, top: 12, bottom: 12, width: 3, borderRadius: 2, backgroundColor: theme.brand.tintLift },
  topBar: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[2],
    paddingBottom: SPACE[2], paddingHorizontal: SPACE[6], borderBottomWidth: 1, borderBottomColor: SEPARATOR, backgroundColor: iOS.sheet as string,
  },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand.ink },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: SEPARATOR, backgroundColor: iOS.sheet as string },
})
