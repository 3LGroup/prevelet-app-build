import React from 'react'
import { View, Switch, Pressable, StyleSheet, Platform, Alert } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, Headline, Body, SecondaryText, Footnote, iOS, iOSRadius as radius } from '../ui'
import { useSettingsStore } from '../../stores/settingsStore'
import { applyLanguage, useT, LANG } from '../../lib/i18n'
import { speak } from '../../lib/voice'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'

/**
 * Accessibility & Inclusivity settings: language (English / العربية + RTL),
 * larger text, high contrast, and voice guidance (TTS).
 */
export function AccessibilityCard({ className }: { className?: string }) {
  const t = useT()
  const { largeText, highContrast, voiceGuidance, visualAlerts,
    setLanguage, setLargeText, setHighContrast, setVoiceGuidance, setVisualAlerts } = useSettingsStore()

  // Switching language restarts the app so everything — text, fonts and the
  // native layout direction, tab bar included — is drawn in it from the start.
  const chooseLanguage = (lang: 'en' | 'ar') => {
    if (lang === LANG) return
    const go = () => {
      setLanguage(lang)
      if (voiceGuidance) speak(lang === 'ar' ? 'تم تغيير اللغة إلى العربية' : 'Language set to English', { force: true })
      void applyLanguage(lang)
    }
    if (Platform.OS === 'web') { go(); return }
    Alert.alert(
      lang === 'ar' ? 'التبديل إلى العربية؟' : 'Switch to English?',
      lang === 'ar' ? 'سيُعاد تشغيل التطبيق لعرضه بالعربية.' : 'The app restarts to show it in English.',
      [
        { text: lang === 'ar' ? 'إلغاء' : 'Cancel', style: 'cancel' },
        { text: lang === 'ar' ? 'تبديل' : 'Switch', onPress: go },
      ],
    )
  }

  const Row = ({ icon, label, value, onChange }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: boolean; onChange: (v: boolean) => void }) => (
    <View style={styles.row}>
      <Ionicons name={icon} size={20} color={iOS.secondaryLabel} style={styles.rowIcon} />
      <Body style={styles.rowLabel}>{label}</Body>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ false: iOS.fill, true: iOS.tint }}
        thumbColor={theme.surface.solid}
        ios_backgroundColor={iOS.fill}
      />
    </View>
  )

  return (
    <Card className={className}>
      <View style={styles.header}>
        <Ionicons name="accessibility-outline" size={18} color={iOS.label} />
        <Headline style={styles.headerTitle}>{t('accessibility')}</Headline>
      </View>

      {/* Language */}
      <SecondaryText style={styles.label}>{t('language')}</SecondaryText>
      <View style={styles.langRow}>
        {(['en', 'ar'] as const).map((lang) => (
          <Pressable
            key={lang}
            onPress={() => chooseLanguage(lang)}
            accessibilityRole="button"
            style={[styles.langChip, LANG === lang ? styles.langChipActive : styles.langChipInactive]}
          >
            <Body weight="600" color={LANG === lang ? iOS.link : iOS.label}>
              {lang === 'en' ? 'English' : 'العربية'}
            </Body>
          </Pressable>
        ))}
      </View>
      {LANG === 'ar' && (
        <Footnote color={iOS.secondaryLabel} style={styles.rtlNote}>
          {t('common.rtlLayoutNote')}
        </Footnote>
      )}

      <Row icon="text-outline" label={t('larger_text')} value={largeText} onChange={setLargeText} />
      <Row icon="contrast-outline" label={t('high_contrast')} value={highContrast} onChange={setHighContrast} />
      <Row icon="volume-high-outline" label={t('voice_guidance')} value={voiceGuidance} onChange={(v) => { setVoiceGuidance(v); if (v) speak(t('common.voiceGuidanceEnabled'), { force: true }) }} />
      <Row icon="flash-outline" label={t('common.flashingAlertsHearing')} value={visualAlerts} onChange={setVisualAlerts} />
    </Card>
  )
}

export default AccessibilityCard

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  headerTitle: { marginStart: 8 },
  label: { marginBottom: 8 },
  langRow: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  langChip: { flex: 1, paddingVertical: 12, borderRadius: radius.row, alignItems: 'center' },
  langChipActive: { backgroundColor: tintAlpha(0.10) },
  langChipInactive: { backgroundColor: iOS.fill },
  rtlNote: { marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  rowIcon: { width: 26 },
  rowLabel: { flex: 1, marginStart: 2 },
})
