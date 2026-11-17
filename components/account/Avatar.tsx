/**
 * The person's avatar: their photo (private storage, signed URL) or their
 * initial on the identity gradient. Optionally tappable with a small camera
 * badge to change it.
 */
import React, { useState } from 'react'
import { View, Image, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, iOS } from '../ui'
import { GradientFill } from '../ui/GradientFill'
import { useAvatarUrl } from '../../lib/account/avatar'
import { theme } from '../../lib/theme'

export function Avatar({
  path, name, size = 88, onPress, busy, accessibilityLabel,
}: {
  path?: string | null
  name?: string | null
  size?: number
  onPress?: () => void
  busy?: boolean
  accessibilityLabel?: string
}) {
  const url = useAvatarUrl(path)
  const [broken, setBroken] = useState(false)
  const initial = (name?.trim()?.[0] ?? '?').toUpperCase()
  const showPhoto = !!url && !broken
  const radius = size / 2
  const badge = Math.max(26, Math.round(size * 0.3))

  const face = (
    <View style={[styles.face, { width: size, height: size, borderRadius: radius, backgroundColor: iOS.navy }]}>
      {showPhoto ? (
        <Image
          source={{ uri: url! }}
          style={{ width: size, height: size }}
          onError={() => setBroken(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <>
          <GradientFill kind="identity" radius={radius} />
          <AppText weight="700" style={{ fontSize: size * 0.4, lineHeight: size * 0.5 }} color={theme.text.onTint}>{initial}</AppText>
        </>
      )}
      {busy ? (
        <View style={[StyleSheet.absoluteFill, styles.busy]}>
          <ActivityIndicator color={theme.text.onTint} />
        </View>
      ) : null}
    </View>
  )

  if (!onPress) return face
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={{ width: size, height: size }}
    >
      {face}
      <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2 }]}>
        <Ionicons name="camera" size={badge * 0.55} color={theme.text.onTint} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  face: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  busy: { alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface.scrim },
  badge: {
    position: 'absolute', bottom: 0, end: 0,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: iOS.tint, borderWidth: 2, borderColor: iOS.sheet,
  },
})

export default Avatar
