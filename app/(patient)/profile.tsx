/**
 * Profile — the Individual's personal hub (File 01 §08). Not a technical
 * settings dump: who you are at the top, then a short list of places.
 *
 *   [ English | العربية ]                  ← prominent language toggle
 *          ( photo )
 *          Legal Name
 *          Called Sara  ✎
 *   Edit profile                        ›
 *   Personal Information · My Health Profile · Healthcare Information
 *   My Bracelet · Caregivers & Sharing
 *   Notifications · Accessibility · Privacy & Settings
 *   Contact Help
 *   Sign Out
 *
 * Each row pushes /account/<section> (app/account/[section].tsx). Multiple
 * roles in one account (File 01 §09) is a later stage; nothing here assumes
 * one person has only one role.
 */
import React, { useState } from 'react'
import { View, Pressable, Alert, Platform, StyleSheet } from 'react-native'
import { useRouter, type Href } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen, ListSection, Row, Input, AppText, Title2, iOS } from '../../components/ui'
import { Avatar } from '../../components/account/Avatar'
import { LanguageToggle } from '../../components/account/LanguageSwitch'
import { EditDialog } from '../../components/account/EditDialog'
import { FeedbackCard } from '../../components/common'
import { ACCOUNT_SECTIONS, type AccountSectionMeta } from '../../components/account/sections'
import { useAuthStore } from '../../stores/authStore'
import { PHONE_VERIFY_ENABLED } from '../../lib/phone'
import { becomeCaregiver, switchToCaregiving } from '../../lib/my-health'
import { AddPatientDialog } from '../../components/caregiver/AddPatientDialog'
import { supabase } from '../../lib/supabase'
import { useSettingsStore } from '../../stores/settingsStore'
import { saveProfile } from '../../lib/account/save'
import { pickPhoto, uploadAvatar, removeAvatarFile, type PhotoSource } from '../../lib/account/avatar'
import { confirmAction, notify } from '../../lib/account/notify'
import { cleanName } from '../../lib/account/validate'
import { TOUCH } from '../../constants/design'
import { t } from '../../lib/i18n'

type PhotoChoice = PhotoSource | 'remove' | null

/** Native action sheet for the avatar; the web picks from files directly. */
function askPhotoSource(hasPhoto: boolean): Promise<PhotoChoice> {
  if (Platform.OS === 'web') return Promise.resolve('library')
  return new Promise((resolve) => {
    Alert.alert(
      t('acct.photoTitle'),
      undefined,
      [
        { text: t('acct.photoTake'), onPress: () => resolve('camera') },
        { text: t('acct.photoChoose'), onPress: () => resolve('library') },
        ...(hasPhoto ? [{ text: t('acct.photoRemove'), style: 'destructive' as const, onPress: () => resolve('remove') }] : []),
        // Android shows at most 3 buttons; with Remove there, Back or a tap outside cancels.
        ...(Platform.OS === 'android' && hasPhoto ? [] : [{ text: t('acct.cancel'), style: 'cancel' as const, onPress: () => resolve(null) }]),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    )
  })
}

export default function ProfileScreen() {
  const router = useRouter()
  const { profile, patient, signOut, user } = useAuthStore()
  const pairedBand = useSettingsStore((s) => s.pairedBand)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const addCaregiverSide = async () => {
    const res = await becomeCaregiver()
    if (!res.ok) notify(t('acct.roleCareForSomeone'), t('acct.switchFailed'))
  }
  const careForSomeone = async () => {
    // Linked already, but the app closed before the caregiver side was added: finish that.
    const { data } = await supabase.rpc('get_caregiver_patients')
    if ((data as unknown[] | null)?.length) {
      await addCaregiverSide()
      switchToCaregiving()
      return
    }
    setConnecting(true)
  }
  const [nameOpen, setNameOpen] = useState(false)
  const [preferred, setPreferred] = useState('')

  const changePhoto = async () => {
    if (!patient?.id || photoBusy) return
    const previous = profile?.avatar_url ?? null
    const choice = await askPhotoSource(!!previous)
    if (!choice) return
    setPhotoBusy(true)
    try {
      if (choice === 'remove') {
        if (await saveProfile({ avatar_url: null })) await removeAvatarFile(previous)
        return
      }
      const picked = await pickPhoto(choice)
      if (picked.status === 'denied') { notify(t('acct.cameraDeniedTitle'), t('acct.cameraDeniedBody')); return }
      if (picked.status !== 'picked') return
      const path = await uploadAvatar(patient.id, picked)
      if (await saveProfile({ avatar_url: path })) await removeAvatarFile(previous)
      else await removeAvatarFile(path)
    } catch (e) {
      console.warn('[profile] photo failed:', e instanceof Error ? e.message : e)
      notify(t('acct.uploadFailed'))
    } finally {
      setPhotoBusy(false)
    }
  }

  const signOutConfirmed = async () => {
    const ok = await confirmAction({
      title: t('acct.signOutTitle'),
      message: t('acct.signOutBody'),
      confirmLabel: t('acct.signOut'),
      destructive: true,
    })
    if (ok) await signOut()
  }

  // Cast: the generated route types (.expo/types) catch up on the next dev
  // server start; the route itself is app/account/[section].tsx.
  const open = (s: AccountSectionMeta) => router.push(`/account/${s.id}` as Href)
  const rows = (group: AccountSectionMeta['group']) =>
    ACCOUNT_SECTIONS.filter((s) => s.group === group).map((s) => (
      <Row
        key={s.id}
        label={t(s.titleKey)}
        icon={s.icon}
        value={s.id === 'bracelet' ? (pairedBand ?? t('acct.braceletNotSetUp')) : undefined}
        onPress={() => open(s)}
      />
    ))

  const name = profile?.name?.trim() || t('acct.yourProfile')

  return (
    <Screen title={t('acct.profileTitle')} maxWidth={760}>
      <LanguageToggle />

      {/* Identity */}
      <View style={styles.identity}>
        <Avatar
          path={profile?.avatar_url}
          name={profile?.preferred_name || profile?.name}
          busy={photoBusy}
          onPress={patient?.id ? changePhoto : undefined}
          accessibilityLabel={t('acct.changePhoto')}
        />
        <Title2 center style={styles.name}>{name}</Title2>
        <Pressable
          onPress={() => { setPreferred(profile?.preferred_name ?? ''); setNameOpen(true) }}
          accessibilityRole="button"
          accessibilityLabel={t('acct.editPreferredName')}
          style={styles.preferred}
        >
          <AppText variant="body" color={profile?.preferred_name ? iOS.secondaryLabel : iOS.link}>
            {profile?.preferred_name
              ? t('acct.calledName', { name: profile.preferred_name })
              : t('acct.whatShouldWeCallYou')}
          </AppText>
          <View style={styles.gap6} />
          <Ionicons name="pencil" size={17} color={iOS.link} />
        </Pressable>
      </View>

      {/* No "Edit profile" row: it opened the same screen as Personal information
          under You (founder, 23 Nov 2026: "we need to only keep one"). */}
      {PHONE_VERIFY_ENABLED && !user?.phoneConfirmed ? (
        <ListSection>
          <Row label={t('auth.verifyPhoneRow')} icon="call-outline" onPress={() => router.push('/onboarding/phone?from=profile' as Href)} />
        </ListSection>
      ) : null}

      <ListSection header={t('acct.groupYou')} style={styles.gap}>{rows('you')}</ListSection>
      <ListSection header={t('acct.groupConnections')} style={styles.gap}>{rows('connections')}</ListSection>
      <ListSection header={t('acct.groupSettings')} style={styles.gap}>{rows('settings')}</ListSection>
      <ListSection style={styles.gap}>{rows('help')}</ListSection>

      {/* "How are we doing?", as on the caregiver Profile (Dr. Lama, 25 Nov 2026). */}
      <View style={styles.gap}>
        <FeedbackCard />
      </View>

      {profile?.role === 'caregiver' ? (
        <ListSection style={styles.gap} footer={t('acct.switchToCaringFooter')}>
          <Row label={t('acct.switchToCaring')} icon="people-outline" onPress={switchToCaregiving} />
        </ListSection>
      ) : (
        <ListSection style={styles.gap} footer={t('sw.careForSomeoneSub')}>
          <Row label={t('acct.roleCareForSomeone')} icon="people-outline" onPress={careForSomeone} />
        </ListSection>
      )}

      <ListSection style={styles.gap}>
        <Row label={t('acct.signOut')} icon="log-out-outline" iconColor={iOS.red} destructive accessory="none" onPress={signOutConfirmed} />
      </ListSection>
      {/* Play / App Store rule: delete the account from inside the app (8 Dec 2026). */}
      <ListSection style={[styles.gap, styles.bottom]}>
        <Row label={t('acct.deleteAccount')} icon="trash-outline" iconColor={iOS.red} destructive onPress={() => router.push('/delete-account' as Href)} />
      </ListSection>

      <AddPatientDialog
        open={connecting}
        onClose={() => setConnecting(false)}
        onConnected={addCaregiverSide}
        onPatientAdded={switchToCaregiving}
      />

      <EditDialog
        open={nameOpen}
        title={t('acct.whatShouldWeCallYou')}
        description={t('acct.preferredNameHelp')}
        onClose={() => setNameOpen(false)}
        onSave={async () => {
          const v = cleanName(preferred)
          if ((v || null) === (profile?.preferred_name || null)) return null
          return (await saveProfile({ preferred_name: v || null }, { quiet: true })) ? null : t('acct.saveFailedBody')
        }}
      >
        <Input
          value={preferred}
          onChangeText={setPreferred}
          placeholder={t('acct.preferredNamePlaceholder')}
          accessibilityLabel={t('acct.preferredName')}
          autoCapitalize="words"
          textContentType="nickname"
          autoFocus
        />
      </EditDialog>
    </Screen>
  )
}

const styles = StyleSheet.create({
  identity: { alignItems: 'center', paddingTop: 24, paddingBottom: 24 },
  name: { marginTop: 14 },
  preferred: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    minHeight: TOUCH.min, paddingHorizontal: 12, marginTop: 2,
  },
  gap6: { width: 6 },
  gap: { marginTop: 28 },
  bottom: { marginBottom: 8 },
})
