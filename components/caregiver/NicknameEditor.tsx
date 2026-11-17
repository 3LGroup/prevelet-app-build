import React, { useEffect, useState, useCallback } from 'react'
import { View, Pressable, Platform, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { iOS, radius } from '../ui/ios'
import { AppText, Footnote, TextInput } from '../ui/Text'
import { GradientFill } from '../ui/GradientFill'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

interface Props {
  patientId: string
  formalName: string
}

/**
 * Lets a caregiver set a warm, recognizable nickname for a care dependent
 * (e.g. "Grandma"). Stored in notification_preferences and used across the
 * dashboard/alerts so notifications feel personal. (Key Meeting Takeaways §5)
 */
export function NicknameEditor({ patientId, formalName }: Props) {
  const { user } = useAuthStore()
  const [nickname, setNickname] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from('notification_preferences')
      .select('nickname')
      .eq('profile_id', user.id)
      .eq('patient_id', patientId)
      .maybeSingle()
    setNickname(data?.nickname || '')
  }, [user, patientId])

  useEffect(() => { load() }, [load])

  const save = async () => {
    if (!user) return
    setSaving(true)
    try {
      await supabase.from('notification_preferences').upsert(
        { profile_id: user.id, patient_id: patientId, nickname: nickname.trim() || null, enabled: true, updated_at: new Date().toISOString() },
        { onConflict: 'profile_id,patient_id' }
      )
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <View style={styles.row}>
      <Ionicons name="pricetag-outline" size={14} color={iOS.secondaryLabel} />
      {editing ? (
        <>
          <TextInput
            value={nickname}
            onChangeText={setNickname}
            placeholder={t('cgc.nicknameFor', { name: formalName })}
            placeholderTextColor={iOS.tertiaryLabel}
            style={styles.input}
            autoFocus
          />
          <Pressable onPress={save} disabled={saving} style={styles.saveBtn}>
            <GradientFill kind="identity" radius={999} />
            <AppText variant="caption1" weight="700" color={theme.text.onTint}>{saving ? t('cgc.saving') : t('cgc.save')}</AppText>
          </Pressable>
        </>
      ) : (
        <Pressable onPress={() => setEditing(true)} style={styles.editTrigger}>
          <Footnote color={iOS.secondaryLabel}>
            {nickname ? t('cgc.nicknameQuoted', { nickname }) : t('cgc.addNickname')}
          </Footnote>
          <Ionicons name="pencil" size={12} color={iOS.tint} style={{ marginStart: 5 }} />
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  input: {
    flex: 1, marginHorizontal: 8, fontSize: 16, color: iOS.label,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
  },
  saveBtn: { paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: iOS.navy, overflow: 'hidden' },
  editTrigger: { flexDirection: 'row', alignItems: 'center', marginStart: 6 },
})

export default NicknameEditor
