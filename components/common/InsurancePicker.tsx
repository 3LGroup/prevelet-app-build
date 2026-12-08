import React, { useEffect, useState } from 'react'
import { View, Modal, Pressable, ScrollView, StyleSheet, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { iOS, radius, cardShadow } from '../ui/ios'
import { AppText, Footnote, TextInput, Title3 } from '../ui/Text'
import { Button } from '../ui/button'
import { KSA_INSURERS } from '../../constants/insurance'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { AndroidKeyboard } from '../ui/AndroidSafe'

/** Insurer names in the app language; the stored slug never changes. */
function insurerName(slug: string, fallback: string): string {
  const key = `common.insurer_${slug}`
  const s = t(key)
  return s === key ? fallback : s
}

interface Props {
  visible: boolean
  provider: string | null
  other: string | null
  onCancel: () => void
  onSave: (provider: string, other: string | null) => void
}

/**
 * iOS sheet for the sign-up insurance question: single-select list of the major
 * KSA insurers plus Other (free text) and None. Reused by onboarding, patient
 * Profile, and caregiver Settings.
 */
export function InsurancePicker({ visible, provider, other, onCancel, onSave }: Props) {
  const [sel, setSel] = useState<string | null>(provider)
  const [otherText, setOtherText] = useState(other ?? '')

  useEffect(() => {
    if (visible) {
      setSel(provider)
      setOtherText(other ?? '')
    }
  }, [visible, provider, other])

  const canSave = !!sel && (sel !== 'other' || otherText.trim().length > 0)

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <AndroidKeyboard>
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Title3>{t('common.healthInsurance')}</Title3>
            <Pressable onPress={onCancel} hitSlop={10}
                accessibilityRole="button" accessibilityLabel={t('close')}>
              <Ionicons name="close" size={22} color={iOS.secondaryLabel} />
            </Pressable>
          </View>
          <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 12 }}>
            {t('common.insuranceQuestion')}
          </Footnote>

          <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
            <View style={styles.list}>
              {KSA_INSURERS.map((ins, i) => {
                const active = sel === ins.slug
                return (
                  <View key={ins.slug}>
                    {i > 0 ? <View style={styles.sep} /> : null}
                    <Pressable onPress={() => setSel(ins.slug)} style={styles.row}>
                      <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{insurerName(ins.slug, ins.label)}</AppText>
                      {active ? <Ionicons name="checkmark" size={20} color={iOS.tint} /> : null}
                    </Pressable>
                  </View>
                )
              })}
            </View>
            {sel === 'other' ? (
              <TextInput
                value={otherText}
                onChangeText={setOtherText}
                placeholder={t('common.insuranceCompanyName')}
                placeholderTextColor={iOS.tertiaryLabel}
                style={[styles.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
                autoFocus
              />
            ) : null}
          </ScrollView>

          <View style={{ marginTop: 14 }}>
            <Button fullWidth disabled={!canSave} onPress={() => sel && onSave(sel, sel === 'other' ? otherText.trim() : null)}>
              {t('save')}
            </Button>
          </View>
        </View>
      </View>
      </AndroidKeyboard>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: theme.surface.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: iOS.groupedBg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 34,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  list: { backgroundColor: iOS.card, borderRadius: radius.card, overflow: 'hidden', ...cardShadow },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator, marginStart: 16 },
  input: {
    backgroundColor: iOS.card,
    borderRadius: radius.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 17,
    color: iOS.label,
    marginTop: 10,
    ...cardShadow,
  },
})

export default InsurancePicker
