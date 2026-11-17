import React, { useState } from 'react'
import { View, Pressable, Platform, Alert, StyleSheet } from 'react-native'
import { TextInput } from '../ui/Text'
import { Ionicons } from '@expo/vector-icons'
import { Card, Headline, Body, SecondaryText, Button, iOS, iOSRadius as radius } from '../ui'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { tintAlpha } from '../../constants/design'
import { t } from '../../lib/i18n'

/**
 * Satisfaction survey + in-app feedback / issue reporting -> feedback table.
 */
export function FeedbackCard({ className }: { className?: string }) {
  const { user } = useAuthStore()
  const [rating, setRating] = useState(0)
  const [message, setMessage] = useState('')
  const [kind, setKind] = useState<'feedback' | 'issue'>('feedback')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async () => {
    if (!user || (rating === 0 && !message.trim())) return
    setSaving(true)
    try {
      const { error } = await supabase.from('feedback').insert({
        profile_id: user.id,
        kind: rating > 0 && !message.trim() ? 'survey' : kind,
        rating: rating || null,
        message: message.trim() || null,
      })
      if (error) throw error
      setDone(true); setRating(0); setMessage('')
    } catch {
      const m = t('common.couldNotSendTryAgain')
      if (Platform.OS === 'web') window.alert(m); else Alert.alert(t('common.error'), m)
    } finally { setSaving(false) }
  }

  if (done) {
    return (
      <Card className={className}>
        <View style={styles.doneWrap}>
          <View style={styles.doneIcon}>
            <Ionicons name="checkmark-circle" size={30} color={iOS.tint} />
          </View>
          <Body>{t('common.thanksForFeedback')}</Body>
          <Pressable onPress={() => setDone(false)} style={styles.sendMore} hitSlop={8}>
            <Body color={iOS.link} weight="600">{t('common.sendMore')}</Body>
          </Pressable>
        </View>
      </Card>
    )
  }

  return (
    <Card className={className}>
      <View style={styles.header}>
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={iOS.label} />
        <Headline style={styles.headerTitle}>{t('common.howAreWeDoing')}</Headline>
      </View>

      <SecondaryText style={styles.label}>{t('common.howSatisfied')}</SecondaryText>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((s) => (
          <Pressable key={s} onPress={() => setRating(s)} accessibilityLabel={s === 1 ? t('common.oneStar') : t('common.nStars', { n: s })} hitSlop={4}>
            <Ionicons name={s <= rating ? 'star' : 'star-outline'} size={30} color={iOS.tint} />
          </Pressable>
        ))}
      </View>

      <View style={styles.kindRow}>
        {(['feedback', 'issue'] as const).map((k) => (
          <Pressable
            key={k}
            onPress={() => setKind(k)}
            style={[styles.kindChip, kind === k ? styles.kindChipActive : styles.kindChipInactive]}
          >
            <Body weight={kind === k ? '600' : '400'} color={kind === k ? iOS.link : iOS.secondaryLabel}>
              {k === 'feedback' ? t('common.generalFeedback') : t('common.reportIssue')}
            </Body>
          </Pressable>
        ))}
      </View>

      <TextInput
        value={message}
        onChangeText={setMessage}
        placeholder={t('common.tellUsMore')}
        placeholderTextColor={iOS.tertiaryLabel}
        multiline
        style={[styles.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
      />
      <Button onPress={submit} loading={saving} disabled={rating === 0 && !message.trim()} size="lg" fullWidth>
        {t('common.send')}
      </Button>
    </Card>
  )
}

export default FeedbackCard

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  headerTitle: { marginStart: 8 },
  doneWrap: { paddingVertical: 12, alignItems: 'center' },
  doneIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 12, backgroundColor: tintAlpha(0.10) },
  sendMore: { marginTop: 10 },
  label: { marginBottom: 8 },
  stars: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  kindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  kindChip: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: radius.pill },
  kindChipActive: { backgroundColor: tintAlpha(0.10) },
  kindChipInactive: { backgroundColor: iOS.fill },
  input: {
    backgroundColor: iOS.fillSecondary,
    borderRadius: radius.row,
    padding: 12,
    fontSize: 17,
    color: iOS.label,
    minHeight: 70,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
})
