/**
 * Delete Account (Google Play and App Store rule; docs/android-play-store.md item 6, 8 Dec 2026).
 * Opened from Profile on both sides; a root screen, so AuthGuard lets either role in.
 *
 *   This permanently deletes your Prevelet account. It can't be undone.
 *   WHAT WILL BE DELETED   account · health information · records · membership · caregivers' access
 *                          (and, for a caregiver, access to the people they care for)
 *   WHAT STAYS             the records of the people you care for (caregivers only)
 *   [ Delete My Account ]  → "Delete your account?" → server → signed out, "Account deleted"
 *
 * Wording is a DRAFT for the founder (acct.delete*). The server does the deleting
 * (lib/account/deleteAccount.ts); demo accounts are refused there and here.
 */
import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Screen, ListSection, Body, Button, iOS } from '../components/ui'
import { useAuthStore } from '../stores/authStore'
import { canDeleteAccount, deleteMyAccount, forgetDeletedAccount } from '../lib/account/deleteAccount'
import { confirmAction, notify } from '../lib/account/notify'
import { LAYOUT, CONTROL } from '../constants/design'
import { theme } from '../lib/theme'
import { t, tg } from '../lib/i18n'

/** A list row whose words wrap (Row keeps its label to one line), so every line reads at 200 % text. */
function Item({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <View style={styles.item}>
      <View style={styles.tile}><Ionicons name={icon} size={17} color={theme.text.onTint} /></View>
      <View style={styles.tileGap} />
      <Body style={styles.itemText}>{text}</Body>
    </View>
  )
}

export default function DeleteAccountScreen() {
  const { user, profile, patient, signOut } = useAuthStore()
  const [busy, setBusy] = useState(false)
  const gender = patient?.gender ?? null
  const hasOwnRecord = !!patient?.id
  const caresForOthers = profile?.role === 'caregiver'
  const allowed = canDeleteAccount(profile?.email ?? user?.email)

  const remove = async () => {
    if (busy || !allowed) return
    const ok = await confirmAction({
      title: tg('acct.deleteConfirmTitle', undefined, gender),
      message: t('acct.deleteConfirmBody'),
      confirmLabel: t('acct.deleteConfirm'),
      destructive: true,
    })
    if (!ok) return
    setBusy(true)
    const result = await deleteMyAccount()
    if (result === 'deleted') {
      await forgetDeletedAccount()
      await signOut()
      notify(t('acct.deleteDoneTitle'), t('acct.deleteDoneBody'))
      return
    }
    setBusy(false)
    notify(result === 'demo' ? t('acct.deleteDemo') : tg('acct.deleteFailed', undefined, gender))
  }

  return (
    <Screen back title={t('acct.deleteAccount')} maxWidth={760}>
      <Body style={styles.intro}>{t('acct.deleteIntro')}</Body>

      <ListSection header={t('acct.deleteWhatHeader')} style={styles.gap}>
        <Item icon="person-outline" text={t('acct.deleteItemLogin')} />
        {hasOwnRecord ? <Item icon="heart-outline" text={t('acct.deleteItemHealth')} /> : null}
        {hasOwnRecord ? <Item icon="document-text-outline" text={t('acct.deleteItemRecords')} /> : null}
        {hasOwnRecord ? <Item icon="card-outline" text={t('acct.deleteItemMembership')} /> : null}
        {hasOwnRecord ? <Item icon="people-outline" text={t('acct.deleteItemCaregivers')} /> : null}
        {caresForOthers ? <Item icon="people-circle-outline" text={tg('acct.deleteItemCaring', undefined, gender)} /> : null}
      </ListSection>

      {caresForOthers ? (
        <ListSection header={t('acct.deleteKeptHeader')} style={styles.gap}>
          <Item icon="folder-open-outline" text={tg('acct.deleteKeptCaring', undefined, gender)} />
        </ListSection>
      ) : null}

      <View style={[styles.gap, styles.bottom]}>
        {allowed ? (
          <Button variant="delete" fullWidth loading={busy} disabled={busy} onPress={remove}>
            {t('acct.deleteButton')}
          </Button>
        ) : (
          <Body color={iOS.secondaryLabel}>{t('acct.deleteDemo')}</Body>
        )}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  intro: { marginTop: 8 },
  gap: { marginTop: 28 },
  bottom: { marginBottom: 24 },
  // Row's own measures (components/ui/List.tsx); gaps are spacers so Arabic mirrors by itself.
  item: { minHeight: LAYOUT.rowHeight, flexDirection: 'row', alignItems: 'center', paddingHorizontal: LAYOUT.margin, paddingVertical: 11 },
  tile: {
    width: CONTROL.listIconTile.size, height: CONTROL.listIconTile.size, borderRadius: CONTROL.listIconTile.radius,
    alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.tint,
  },
  tileGap: { width: 12 },
  itemText: { flex: 1 },
})
