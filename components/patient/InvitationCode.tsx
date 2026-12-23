/** The invitation code with its expiry and Share, in Caregivers & Sharing and at the end of sign-up. */
import React from 'react'
import { View, StyleSheet, Platform, Share } from 'react-native'
import { Button, iOS, Footnote, Title1 } from '../ui'
import type { Invitation } from '../../lib/care-team'
import { useT, fmtDateTime } from '../../lib/i18n'

export function InvitationCode({ invite }: { invite: Invitation }) {
  const tr = useT()
  const share = async () => {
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
  return (
    <View style={styles.codeBox}>
      <Footnote color={iOS.secondaryLabel} center>{tr('team.codeTitle')}</Footnote>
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
  )
}

const styles = StyleSheet.create({
  codeBox: { borderRadius: 12, padding: 16, backgroundColor: iOS.fill },
})
