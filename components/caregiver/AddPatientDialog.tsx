import React, { useState } from 'react'
import { View, Modal, Pressable, StyleSheet, KeyboardAvoidingView, Platform, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Button } from '../ui/button'
import { iOS, radius } from '../ui/ios'
import { AppText, Footnote, TextInput, Title2, Title3 } from '../ui/Text'
import { redeemInvitation, normaliseCode } from '../../lib/care-team'
import { STATUS } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

interface AddPatientDialogProps {
  open: boolean
  onClose: () => void
  onPatientAdded: () => void
  /** Runs as soon as the code is accepted, before the confirmation shows. */
  onConnected?: () => void | Promise<void>
}

/**
 * Connect to a care dependent (File 02). The invitation code is the ONLY way
 * in: the person (or their Care Admin) created it and chose to share it — that
 * is the consent. The old "search by email" path linked without consent and
 * is gone, with the policies that allowed it
 * (migration 20261025000000_close_consent_bypass).
 *
 * Arabic (Dr. Lama, 25 Nov 2026: "moved to the right a bit, I can't read"): the sheet was a
 * percentage width around a ScrollView, which iOS lays out offset in right-to-left and clips
 * on one edge. It now has a width in points and no scroll view (the form is short); the
 * keyboard pushes it up instead.
 */
export function AddPatientDialog({ open, onClose, onPatientAdded, onConnected }: AddPatientDialogProps) {
  const { width } = useWindowDimensions()
  const sheetWidth = Math.min(width - 32, 420)
  const [code, setCode] = useState('')
  const [relationship, setRelationship] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [connectedName, setConnectedName] = useState<string | null>(null)
  const [error, setError] = useState('')

  const resetState = () => {
    setError('')
    setCode('')
    setRelationship('')
    setConnectedName(null)
  }

  const handleClose = () => {
    const linked = connectedName !== null
    resetState()
    onClose()
    if (linked) onPatientAdded()
  }

  const connectWithCode = async () => {
    const clean = normaliseCode(code)
    if (clean.length !== 6) { setError(t('team.enterCode')); return }
    setConnecting(true)
    setError('')
    const res = await redeemInvitation(clean, relationship)
    setConnecting(false)
    if (!res.ok) { setError(t(res.errorKey)); return }
    await onConnected?.()
    setConnectedName(res.patientName || t('cgc.unknown'))
  }

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={styles.scrim} onPress={handleClose}>
        <Pressable style={[styles.sheet, { width: sheetWidth }]} onPress={(e) => e.stopPropagation()}>
          {/* Header */}
          <View style={styles.header}>
            <Title2 color={iOS.label} style={{ flex: 1 }}>{t('team.connectTitle')}</Title2>
            <Pressable onPress={handleClose} hitSlop={10} style={styles.closeBtn}
                accessibilityRole="button" accessibilityLabel={t('cgc.close')}>
              <Ionicons name="close" size={24} color={iOS.secondaryLabel} />
            </Pressable>
          </View>

          {connectedName !== null ? (
            <View style={styles.done}>
              <Ionicons name="checkmark-circle" size={48} color={STATUS.normal} />
              <Title3 center style={{ marginTop: 12 }}>{t('team.connected', { name: connectedName })}</Title3>
              <View style={{ height: 20 }} />
              <Button onPress={handleClose}>{t('cgc.ok')}</Button>
            </View>
          ) : (
            <View style={styles.content}>
              <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginBottom: 16 }}>{t('team.connectIntro')}</AppText>

              <AppText variant="subhead" weight="600" color={iOS.label} style={{ marginBottom: 8 }}>
                {t('team.codeLabel')}
              </AppText>
              <TextInput
                value={code}
                onChangeText={(v) => setCode(v.toUpperCase())}
                placeholder={t('team.codePlaceholder')}
                placeholderTextColor={iOS.tertiaryLabel}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={9}
                accessibilityLabel={t('team.codeLabel')}
                style={[styles.input, styles.codeInput]}
                onSubmitEditing={connectWithCode}
              />

              <AppText variant="subhead" weight="600" color={iOS.label} style={{ marginTop: 16, marginBottom: 8 }}>
                {t('team.relationshipLabel')}
              </AppText>
              <TextInput
                value={relationship}
                onChangeText={setRelationship}
                placeholder={t('team.relationshipPlaceholder')}
                placeholderTextColor={iOS.tertiaryLabel}
                maxLength={40}
                accessibilityLabel={t('team.relationshipLabel')}
                style={styles.input}
              />

              {error ? <Footnote color={theme.status.redText} style={{ marginTop: 12 }} accessibilityLiveRegion="polite">{error}</Footnote> : null}

              <View style={{ height: 20 }} />
              <Button onPress={connectWithCode} loading={connecting} disabled={connecting}>{t('team.connect')}</Button>
            </View>
          )}

          <View style={styles.footer}>
            <Button variant="ghost" onPress={handleClose}>{t('cgc.cancel')}</Button>
          </View>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { flex: 1, backgroundColor: theme.surface.scrim, justifyContent: 'center', alignItems: 'center', padding: 16 },
  sheet: { backgroundColor: iOS.sheet, borderRadius: radius.sheet, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },
  input: { backgroundColor: iOS.fill, borderRadius: radius.card, paddingHorizontal: 14, minHeight: 48, fontSize: 17, color: iOS.label },
  codeInput: { fontSize: 24, letterSpacing: 6, textAlign: 'center', fontWeight: '600' },
  done: { padding: 24, alignItems: 'stretch' },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
})

export default AddPatientDialog
