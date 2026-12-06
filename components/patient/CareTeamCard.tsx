import React, { useEffect, useState, useCallback } from 'react'
import { View, StyleSheet, Platform, Alert, Share, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, Badge, Button, iOS, Headline, Body, Footnote, SecondaryText, Title1 } from '../ui'
import { supabase } from '../../lib/supabase'
import { createInvitation, removeCaregiver, setCaregiverRole, type Invitation } from '../../lib/care-team'
import { useAuthStore } from '../../stores/authStore'
import type { CareTeamMember } from '../../types/database'
import { useT, fmtDate, fmtDateTime } from '../../lib/i18n'
import { GradientFill } from '../ui/GradientFill'
import { theme } from '../../lib/theme'

/**
 * Caregivers & Sharing (File 01 Profile, File 02 linking).
 *
 * The patient decides who sees their information: they create a single-use
 * invitation code (expires in 48 h) and share it; whoever redeems it is linked.
 * They can remove any caregiver at any time. The base plan has one caregiver
 * place (patients.caregiver_slots).
 *
 * The person chooses which caregiver is the Care Admin (founder, 24 Nov 2026: "Ensure the
 * Individual can select and assign which caregiver will be the Caregiver Admin through the
 * Caregivers & Sharing section"). One Care Admin at a time: the new one is set first, then
 * the previous one becomes a caregiver (set_caregiver_role keeps at least one admin).
 */
export function CareTeamCard({ className }: { className?: string }) {
  const tr = useT()
  const patient = useAuthStore((s) => s.patient)
  const [members, setMembers] = useState<CareTeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [invite, setInvite] = useState<Invitation | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('get_patient_caregivers')
    if (!error) setMembers((data as CareTeamMember[]) || [])
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const slots = Math.max(patient?.caregiver_slots ?? 1, members.length)
  const full = members.length >= slots

  const makeCode = async () => {
    setBusy(true)
    setMessage(null)
    const res = await createInvitation(patient?.id)
    setBusy(false)
    if (res.ok) setInvite(res.invite)
    else setMessage(tr(res.errorKey === 'team.errGeneric' ? 'team.codeFailed' : res.errorKey))
  }

  const share = async () => {
    if (!invite) return
    const msg = tr('team.codeShareMessage', { code: invite.code, when: fmtDateTime(invite.expires_at) })
    try {
      if (Platform.OS === 'web') {
        if ((navigator as any).share) await (navigator as any).share({ text: msg })
        else await navigator.clipboard?.writeText(msg)
      } else {
        await Share.share({ message: msg })
      }
    } catch { /* the person cancelled the share sheet */ }
  }

  const remove = (m: CareTeamMember) => {
    if (!patient) return
    const name = m.name || tr('team.caregiverFallback')
    const go = async () => {
      const res = await removeCaregiver(patient.id, m.caregiver_id)
      if (!res.ok) setMessage(tr('team.removeFailed'))
      load()
    }
    const msg = tr('team.removeConfirm', { name })
    if (Platform.OS === 'web') { if (window.confirm(msg)) go() }
    else Alert.alert(tr('team.remove'), msg, [
      { text: tr('cancel'), style: 'cancel' },
      { text: tr('team.remove'), style: 'destructive', onPress: go },
    ])
  }

  const makeAdmin = (m: CareTeamMember) => {
    if (!patient) return
    const name = m.name || tr('team.caregiverFallback')
    const go = async () => {
      setMessage(null)
      const res = await setCaregiverRole(patient.id, m.caregiver_id, 'care_admin')
      if (!res.ok) { setMessage(tr('team.makeAdminFailed')); return }
      for (const other of members) {
        if (other.caregiver_id !== m.caregiver_id && other.role === 'care_admin') {
          await setCaregiverRole(patient.id, other.caregiver_id, 'caregiver')
        }
      }
      load()
    }
    const msg = tr('team.makeAdminConfirm', { name })
    if (Platform.OS === 'web') { if (window.confirm(msg)) go() }
    else Alert.alert(tr('team.makeAdmin'), msg, [
      { text: tr('cancel'), style: 'cancel' },
      { text: tr('team.makeAdmin'), onPress: go },
    ])
  }

  return (
    <Card className={className}>
      <View className="flex-row items-center justify-between mb-3">
        <Headline>{tr('team.title')}</Headline>
        {members.length > 0 && <Badge variant="secondary">{members.length}</Badge>}
      </View>

      {loading ? (
        <SecondaryText style={{ paddingVertical: 8 }}>{tr('patient.loading')}</SecondaryText>
      ) : members.length === 0 ? (
        <View className="py-3 items-center">
          <Ionicons name="people-outline" size={24} color={iOS.tertiaryLabel} style={{ marginBottom: 10 }} />
          <Body center>{tr('team.empty')}</Body>
          <SecondaryText center style={{ paddingHorizontal: 16, marginTop: 4 }}>{tr('team.emptyHint')}</SecondaryText>
        </View>
      ) : (
        members.map((m, i) => (
          <View
            key={m.caregiver_id}
            className="flex-row items-center"
            style={{ paddingVertical: 11, borderBottomWidth: i < members.length - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: iOS.separator }}
          >
            <View className="w-11 h-11 rounded-full items-center justify-center" style={{ backgroundColor: iOS.navy, overflow: 'hidden', marginEnd: 12 }}>
              <GradientFill kind="identity" radius={999} />
              <Body weight="700" color={theme.text.onTint}>{m.name?.[0]?.toUpperCase() || '?'}</Body>
            </View>
            <View className="flex-1">
              <Body weight="600" numberOfLines={1}>{m.name || tr('team.caregiverFallback')}</Body>
              <Footnote color={iOS.secondaryLabel} numberOfLines={1}>
                {[m.role === 'care_admin' ? tr('team.roleAdmin') : tr('team.roleCaregiver'),
                  m.relationship,
                  m.linked_at ? tr('team.since', { date: fmtDate(m.linked_at, { month: 'short', day: 'numeric', year: 'numeric' }) }) : null,
                ].filter(Boolean).join(' · ')}
              </Footnote>
            </View>
            {m.role !== 'care_admin' ? (
              <Pressable onPress={() => makeAdmin(m)} hitSlop={8} accessibilityRole="button"
                accessibilityLabel={`${tr('team.makeAdmin')} ${m.name ?? ''}`} style={[styles.removeBtn, { marginEnd: 16 }]}>
                <Footnote color={theme.brand.tintText} weight="600">{tr('team.makeAdmin')}</Footnote>
              </Pressable>
            ) : null}
            <Pressable onPress={() => remove(m)} hitSlop={8} accessibilityRole="button"
              accessibilityLabel={`${tr('team.remove')} ${m.name ?? ''}`} style={styles.removeBtn}>
              <Footnote color={theme.brand.tintText} weight="600">{tr('team.remove')}</Footnote>
            </Pressable>
          </View>
        ))
      )}

      {/* Who is Care Admin (founder, 25 Nov 2026: "Where can I decide who's admin?"). */}
      {!loading && members.length < 2 ? (
        <Footnote color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{tr('team.adminHint')}</Footnote>
      ) : null}

      {invite ? (
        <View style={[styles.codeBox, { backgroundColor: iOS.fill }]}>
          <Footnote color={iOS.secondaryLabel}>{tr('team.codeTitle')}</Footnote>
          <Title1 center selectable style={{ letterSpacing: 6, marginVertical: 6 }} accessibilityLabel={invite.code.split('').join(' ')}>
            {invite.code}
          </Title1>
          <Footnote color={iOS.secondaryLabel} center>
            {tr('team.codeBody', { when: fmtDateTime(invite.expires_at) })}
          </Footnote>
          <Button variant="tinted" icon="square.and.arrow.up" onPress={share} fullWidth className="mt-3">
            {tr('team.codeShare')}
          </Button>
        </View>
      ) : full && !loading ? (
        <Footnote color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{tr('team.noSlots', { n: slots })}</Footnote>
      ) : !loading ? (
        <Button variant="tinted" icon="plus" onPress={makeCode} loading={busy} disabled={busy} fullWidth className="mt-3">
          {members.length ? tr('team.inviteAnother') : tr('team.invite')}
        </Button>
      ) : null}

      {message ? <Footnote color={theme.status.redText} style={{ marginTop: 8 }}>{message}</Footnote> : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  removeBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  codeBox: { marginTop: 12, borderRadius: 12, padding: 16 },
})

export default CareTeamCard
