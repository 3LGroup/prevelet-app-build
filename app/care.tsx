/**
 * Care — the brand board's Care screen.
 *
 *   Care
 *   Proactive care, personalized for you.
 *   ▸ Health Insights         Trends and patterns
 *   ▸ Early Detection         Spot changes early
 *   ▸ Personalized Guidance   Your medicines and daily plan
 *   ▸ Care Team               You're supported
 *   [ Send a message to your care team → ]
 *
 * Each row opens the part of the app that does that job. The message card is
 * deliberately NOT the emergency help flow: that raises a high-severity alert,
 * and a friendly "hello" must never page a family in a panic. It sends a
 * low-severity note that lands in the care team's Alerts, and the native
 * page sheet it opens is UIKit's own.
 */
import React, { useState, useMemo } from 'react'
import { View, Pressable, Modal, ScrollView, StyleSheet, Platform, KeyboardAvoidingView } from 'react-native'
import { TextInput } from '../components/ui/Text'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import {
  Screen, AppText, Footnote, Headline, Body, iOS, Glass, Button,
  BarButton,
} from '../components/ui'
import { useAuthStore } from '../stores/authStore'
import { supabase } from '../lib/supabase'
import { broadcastAlert } from '../lib/realtime-alerts'
import { BRAND, PLAIN, SHADOW, tintAlpha } from '../constants/design'
import { theme } from '../lib/theme'
import { t } from '../lib/i18n'
import { ForwardArrow, ForwardChevron } from '../components/ui/DirectionalIcon'
import { SheetSafeArea } from '../components/ui/AndroidSafe'

// title / subtitle are translation keys, resolved at render.
const ROWS: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string; href: string }[] = [
  { icon: 'analytics-outline', title: 'patient.careRowInsightsTitle', subtitle: 'patient.careRowInsightsSub', href: '/insights' },
  { icon: 'shield-checkmark-outline', title: 'patient.careRowDetectionTitle', subtitle: 'patient.careRowDetectionSub', href: '/medical/observations' },
  { icon: 'clipboard-outline', title: 'patient.careRowGuidanceTitle', subtitle: 'patient.careRowGuidanceSub', href: '/medications' },
  { icon: 'people-outline', title: 'patient.careRowTeamTitle', subtitle: 'patient.careRowTeamSub', href: '/(patient)/profile' },
]

// `text` is what gets SAVED to the care team's alert — it stays English.
// `label` is the translation key for the on-screen button only.
const QUICK: { text: string; label: string }[] = [
  { text: "I'm feeling well today", label: 'patient.careQuickWell' },
  { text: 'Please give me a call', label: 'patient.careQuickCall' },
  { text: 'I need a medicine refill', label: 'patient.careQuickRefill' },
  { text: 'I have a question', label: 'patient.careQuickQuestion' },
]

export default function CareScreen() {
  const { patient, profile } = useAuthStore()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const first = (profile?.name || '?')[0]?.toUpperCase()

  const send = async (message: string) => {
    const body = message.trim()
    if (!patient || !body || state === 'sending') return
    setState('sending')
    const reason = `Message from ${profile?.name?.split(' ')[0] || 'your care dependent'}: ${body}`
    const { error } = await supabase.from('alerts').insert({
      patient_id: patient.id,
      severity: 'low',          // a note, never an alarm
      reason,
      acknowledged: false,
      state: 'open',
    })
    if (error) { setState('error'); return }
    await broadcastAlert({ patient_id: patient.id, severity: 'low', reason })
    setState('sent'); setText('')
  }

  const profileButton = useMemo(
    () => <BarButton label={first} onPress={() => router.navigate('/(patient)/profile')} accessibilityLabel={t('patient.profileA11y')} />,
    [first],
  )

  return (
    <Screen
      back
      title={t('patient.careTitle')}
      subtitle={t('patient.careSubtitle')}
      ground="home"
      headerRight={profileButton}
    >
      <View style={{ gap: 10 }}>
        {ROWS.map((r) => (
          <Glass key={r.title} material="thick" radius={22} border={false} style={SHADOW.card}>
            <Pressable onPress={() => (r.href.startsWith('/(patient)') ? router.navigate(r.href as any) : router.push(r.href as any))} style={styles.row}
              accessibilityRole="button" accessibilityLabel={`${t(r.title)}. ${t(r.subtitle)}`}>
              <View style={styles.rowIcon}>
                <Ionicons name={r.icon} size={20} color={BRAND.indigo} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText weight="600" style={{ fontSize: 17, color: PLAIN.label }}>{t(r.title)}</AppText>
                <Footnote color={iOS.secondaryLabel}>{t(r.subtitle)}</Footnote>
              </View>
              <ForwardChevron size={18} color={iOS.tertiaryLabel} />
            </Pressable>
          </Glass>
        ))}
      </View>

      {/* the brand board's message card */}
      <Pressable
        onPress={() => { setState('idle'); setOpen(true) }}
        accessibilityRole="button"
        accessibilityLabel={t('patient.careMessageA11y')}
        style={[styles.cta, SHADOW.raised]}
      >
        {/* Her primary button colour (#5A61AC, white text 5.6:1), not a dark navy plate. */}
        <View style={[StyleSheet.absoluteFill, { borderRadius: 22, backgroundColor: theme.button.filled.fill }]} />
        <AppText weight="600" style={styles.ctaText}>{t('patient.careCta')}</AppText>
        <View style={styles.ctaArrow}>
          <ForwardArrow size={20} color={BRAND.indigo} />
        </View>
      </Pressable>

      {/* A native page sheet on iOS (presentationStyle="pageSheet"). */}
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet"
        onRequestClose={() => setOpen(false)} transparent={Platform.OS === 'web'}>
        <SheetSafeArea color={theme.brand.canvas}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
          <View style={styles.sheet}>
            <View style={styles.grabber} />
            <View style={styles.sheetHead}>
              <Headline>{t('patient.careSheetTitle')}</Headline>
              <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('patient.close')}>
                <Ionicons name="close-circle" size={28} color={iOS.tertiaryLabel} />
              </Pressable>
            </View>

            {state === 'sent' ? (
              <View style={styles.sent}>
                <Ionicons name="checkmark-circle" size={48} color={theme.status.greenText} />
                <Headline style={{ marginTop: 10 }}>{t('patient.careSent')}</Headline>
                <Body color={iOS.secondaryLabel} center style={{ marginTop: 4 }}>
                  {t('patient.careSentBody')}
                </Body>
                <View style={{ marginTop: 20, alignSelf: 'stretch' }}>
                  <Button onPress={() => setOpen(false)} fullWidth>{t('patient.done')}</Button>
                </View>
              </View>
            ) : (
              <ScrollView keyboardShouldPersistTaps="handled">
                <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 10 }}>
                  {t('patient.careUrgentHint')}
                </Footnote>
                <View style={styles.quick}>
                  {QUICK.map((q) => (
                    <Pressable key={q.text} onPress={() => send(q.text)} style={styles.quickChip}
                      accessibilityRole="button" accessibilityLabel={t('patient.careQuickSendA11y', { message: t(q.label) })}>
                      <AppText style={{ fontSize: 16, color: PLAIN.label }}>{t(q.label)}</AppText>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder={t('patient.carePlaceholder')}
                  placeholderTextColor={PLAIN.tertiaryLabel}
                  multiline
                  style={styles.input}
                  accessibilityLabel={t('patient.careMessageInputA11y')}
                />
                {state === 'error' ? (
                  <Footnote color={theme.status.redText} style={{ marginBottom: 8 }}>{t('patient.careSendError')}</Footnote>
                ) : null}
                <Button onPress={() => send(text)} disabled={!text.trim() || state === 'sending'}
                  loading={state === 'sending'} fullWidth>{t('patient.careSendButton')}</Button>
              </ScrollView>
            )}
          </View>
        </KeyboardAvoidingView>
        </SheetSafeArea>
      </Modal>
    </Screen>
  )
}

const styles = StyleSheet.create({
  avatar: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, minHeight: 68 },
  rowIcon: {
    width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tintAlpha(0.12),
  },
  cta: {
    marginTop: 18, borderRadius: 22, overflow: 'hidden', minHeight: 92,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 18,
  },
  ctaText: { flex: 1, color: theme.text.onTint, fontSize: 18, lineHeight: 24 },
  ctaArrow: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: theme.surface.solid,
    alignItems: 'center', justifyContent: 'center',
  },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: Platform.OS === 'web' ? theme.surface.scrim : undefined },
  sheet: {
    flex: Platform.OS === 'web' ? undefined : 1, maxHeight: Platform.OS === 'web' ? '80%' : undefined,
    backgroundColor: theme.brand.canvas, borderTopLeftRadius: 38, borderTopRightRadius: 38,
    paddingHorizontal: 20, paddingBottom: 30,
  },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: theme.text.tertiary, alignSelf: 'center', marginTop: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 16 },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  quickChip: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999,
    backgroundColor: tintAlpha(0.10),
  },
  input: {
    minHeight: 110, borderRadius: 14, padding: 14, marginBottom: 14, fontSize: 17, color: PLAIN.label,
    backgroundColor: theme.surface.wheelWell, textAlignVertical: 'top',
  },
  sent: { alignItems: 'center', paddingVertical: 30 },
})
