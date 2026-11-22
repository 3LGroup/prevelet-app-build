import React, { useCallback, useState } from 'react'
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { AddPatientDialog } from '../caregiver/AddPatientDialog'
import { AppText } from '../ui/Text'
import { useCarePeople } from '../../hooks/useCarePeople'
import { notify } from '../../lib/account/notify'
import { startMyHealth, switchToCaregiving, switchToPerson } from '../../lib/my-health'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { useAuthStore } from '../../stores/authStore'

export type ActiveProfile =
  | { kind: 'me' }
  | { kind: 'caregiving' }
  | { kind: 'person'; id: string; name: string }

const AVATAR = 52

function Member({ label, a11y, icon, initial, active, dashed, onPress }: {
  label: string
  a11y?: string
  icon?: keyof typeof Ionicons.glyphMap
  initial?: string
  active?: boolean
  dashed?: boolean
  onPress: () => void
}) {
  const ink = active ? theme.text.onTint : theme.brand.tintText
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={active ? t('sw.currentA11y', { name: a11y ?? label }) : a11y ?? label}
      aria-current={active ? 'true' : undefined}
      style={styles.member}
    >
      <View style={[styles.ring, active && styles.ringOn]}>
        <View style={[styles.avatar, active ? styles.avatarOn : dashed ? styles.avatarAdd : null]}>
          {icon
            ? <Ionicons name={icon} size={24} color={ink} />
            : <AppText variant="headline" color={ink}>{initial}</AppText>}
        </View>
      </View>
      <AppText variant="subhead" weight={active ? '600' : '400'} numberOfLines={1} center style={styles.name}>{label}</AppText>
    </Pressable>
  )
}

/**
 * My Care Circle (Nov 2026 item 3, File 01 §09): every profile one login holds, in
 * a row: everyone you care for together, My Health, and each person. One tap
 * switches, and the filled, ringed circle with its bold name always shows who is on
 * screen. Only accounts with a caregiver side see it; each profile's records stay
 * its own.
 */
/** Everything the switchers need: who this login holds, and how to open each. */
function useProfileSwitch(current: ActiveProfile) {
  const hasOwnRecord = useAuthStore((s) => !!s.patient)
  const { people, failed, load } = useCarePeople()
  useFocusEffect(useCallback(() => { load() }, [load]))

  const openMyHealth = async () => {
    if (current.kind === 'me') return
    const res = await startMyHealth() // AuthGuard then routes to setup or My Health
    if (!res.ok) notify(t('acct.startMyHealth'), t('acct.switchFailed'))
  }

  const openEveryone = () => {
    if (current.kind === 'me') switchToCaregiving() // AuthGuard takes it from here
    else if (current.kind === 'person') router.navigate('/(caregiver)' as never)
  }

  const openPerson = (id: string) => {
    if (current.kind === 'person') {
      // Swap in place, so Back still means the people list, not the last person.
      if (current.id !== id) router.replace(`/patient/${id}` as never)
    } else if (current.kind === 'me') {
      switchToPerson(id)
    } else {
      router.push(`/patient/${id}` as never)
    }
  }

  return { hasOwnRecord, people, failed, load, openMyHealth, openEveryone, openPerson }
}

export function ProfileSwitcher({ current, onPeopleChanged }: { current: ActiveProfile; onPeopleChanged?: () => void }) {
  const { people, failed, load, openMyHealth, openEveryone, openPerson } = useProfileSwitch(current)
  const [connecting, setConnecting] = useState(false)

  return (
    <View>
      <AppText variant="subhead" weight="600" accessibilityRole="header" color={theme.text.secondaryStrong} style={styles.title}>{t('sw.circle')}</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
        <Member label={t('cgd.filterEveryone')} a11y={t('sw.caregiving')} icon="people" active={current.kind === 'caregiving'} onPress={openEveryone} />
        {/* My Health is no circle of its own (caregiver notes, 22 Nov 2026): it shows only
            while it is the profile on screen, and is reached from the Switch list. */}
        {current.kind === 'me' ? (
          <Member label={t('acct.myHealthHeader')} icon="heart" active onPress={openMyHealth} />
        ) : null}
        {people.map((p) => {
          const name = p.name || t('cgc.unknown')
          return (
            <Member
              key={p.id}
              label={name.trim().split(/\s+/)[0]}
              a11y={p.relationship ? `${name}, ${p.relationship}` : name}
              initial={name.trim().charAt(0).toUpperCase()}
              active={current.kind === 'person' && current.id === p.id}
              onPress={() => openPerson(p.id)}
            />
          )
        })}
        <Member label={t('cgc.add')} a11y={t('cg.addPatient')} icon="add" dashed onPress={() => setConnecting(true)} />
      </ScrollView>
      {failed ? <AppText variant="subhead" color={theme.text.secondaryStrong} accessibilityLiveRegion="polite">{t('sw.loadFailed')}</AppText> : null}

      <AddPatientDialog
        open={connecting}
        onClose={() => setConnecting(false)}
        onPatientAdded={() => { load(); onPeopleChanged?.() }}
      />
    </View>
  )
}

/**
 * The caregiver Home's upper-right control (founder's handoff, 15 Nov 2026:
 * "Caregiver upper-right is person/screen switcher instead of HELP; ensure
 * profile context visible"). The pill names who is on screen; it opens the
 * same list as My Care Circle.
 */
export function ProfileSwitchButton({ current, onPeopleChanged }: { current: ActiveProfile; onPeopleChanged?: () => void }) {
  const { hasOwnRecord, people, openMyHealth, openEveryone, openPerson, load } = useProfileSwitch(current)
  const [open, setOpen] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const now = current.kind === 'caregiving' ? t('cgd.filterEveryone')
    : current.kind === 'me' ? t('acct.myHealthHeader')
    : current.name.trim().split(/\s+/)[0]
  const pick = (fn: () => void) => { setOpen(false); fn() }

  const rows: { key: string; label: string; icon?: keyof typeof Ionicons.glyphMap; initial?: string; active: boolean; onPress: () => void }[] = [
    { key: 'everyone', label: t('cgd.filterEveryone'), icon: 'people', active: current.kind === 'caregiving', onPress: openEveryone },
    { key: 'me', label: hasOwnRecord ? t('acct.myHealthHeader') : t('acct.startMyHealth'), icon: 'heart', active: current.kind === 'me', onPress: openMyHealth },
    ...people.map((p) => {
      const name = p.name || t('cgc.unknown')
      return {
        key: p.id, label: name, initial: name.trim().charAt(0).toUpperCase(),
        active: current.kind === 'person' && current.id === p.id, onPress: () => openPerson(p.id),
      }
    }),
  ]

  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={t('sw.switchA11y', { name: now })}
        hitSlop={4} style={styles.pill}>
        <Ionicons name={current.kind === 'caregiving' ? 'people' : current.kind === 'me' ? 'heart' : 'person'} size={16} color={theme.brand.tintText} />
        <AppText variant="subhead" weight="600" color={theme.brand.tintText} numberOfLines={1} style={{ maxWidth: 110 }}>{now}</AppText>
        <Ionicons name="chevron-down" size={14} color={theme.brand.tintText} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)} accessibilityLabel={t('cancel')} accessibilityRole="button" />
        <View style={[styles.sheet, Platform.OS === 'web' ? { maxWidth: 520, alignSelf: 'center', width: '100%' } : null]}>
          <AppText variant="headline" accessibilityRole="header" style={{ marginBottom: 8 }}>{t('sw.circle')}</AppText>
          <ScrollView style={{ maxHeight: 420 }}>
            {rows.map((r) => (
              <Pressable key={r.key} onPress={() => pick(r.onPress)} accessibilityRole="button"
                accessibilityLabel={r.active ? t('sw.currentA11y', { name: r.label }) : r.label}
                aria-current={r.active ? 'true' : undefined} style={styles.sheetRow}>
                <View style={[styles.rowAvatar, r.active ? styles.avatarOn : null]}>
                  {r.icon
                    ? <Ionicons name={r.icon} size={18} color={r.active ? theme.text.onTint : theme.brand.tintText} />
                    : <AppText variant="subhead" weight="600" color={r.active ? theme.text.onTint : theme.brand.tintText}>{r.initial}</AppText>}
                </View>
                <AppText variant="body" weight={r.active ? '600' : '400'} style={{ flex: 1 }} numberOfLines={1}>{r.label}</AppText>
                {r.active ? <Ionicons name="checkmark" size={20} color={theme.brand.tintText} /> : null}
              </Pressable>
            ))}
            <Pressable onPress={() => pick(() => setConnecting(true))} accessibilityRole="button" accessibilityLabel={t('cg.addPatient')} style={styles.sheetRow}>
              <View style={[styles.rowAvatar, styles.avatarAdd]}>
                <Ionicons name="add" size={18} color={theme.brand.tintText} />
              </View>
              <AppText variant="body" style={{ flex: 1 }}>{t('cg.addPatient')}</AppText>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <AddPatientDialog
        open={connecting}
        onClose={() => setConnecting(false)}
        onPatientAdded={() => { load(); onPeopleChanged?.() }}
      />
    </>
  )
}

const styles = StyleSheet.create({
  title: { marginBottom: 8 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12,
    borderRadius: 999, backgroundColor: theme.button.tinted.fill,
  },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.surface.scrim },
  sheet: {
    marginTop: 'auto', backgroundColor: theme.surface.solid, padding: 20, paddingBottom: 36,
    borderTopLeftRadius: 22, borderTopRightRadius: 22,
  },
  sheetRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.surface.separator,
  },
  rowAvatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand.tintPale },
  row: { flexDirection: 'row', gap: 4, paddingVertical: 2 },
  member: { width: 80, minHeight: 84, alignItems: 'center', gap: 4 },
  ring: { width: AVATAR + 8, height: AVATAR + 8, borderRadius: (AVATAR + 8) / 2, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderColor: theme.brand.tintText },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand.tintPale },
  avatarOn: { backgroundColor: theme.brand.tintText },
  avatarAdd: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: theme.brand.tintText },
  name: { width: '100%' },
})
