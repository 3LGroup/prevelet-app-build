/**
 * Choose a Workout (founder's workout PDF, 21 Dec 2026, page 2): her nine types. Choosing one
 * starts the timer and opens the recording; "Other" asks for a name first. Only one recording at
 * a time: with one already running this screen opens it instead. The person only.
 */
import React, { useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Screen, Card, Body, Footnote, Input, Button, iOS, ForwardChevron } from '../../components/ui'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { useWorkoutStore } from '../../stores/workoutStore'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { TOUCH } from '../../constants/design'
import { CUSTOM_NAME_MAX, WORKOUT_KINDS, kindKey, type WorkoutKind } from '../../lib/workouts/workouts'

export default function ChooseWorkout() {
  const { patient, viewer } = useTargetPatient()
  const active = useWorkoutStore((s) => s.active)
  const start = useWorkoutStore((s) => s.start)
  const [other, setOther] = useState(false)
  const [name, setName] = useState('')

  const begin = (kind: WorkoutKind, custom: string | null) => {
    if (!patient?.id || viewer !== 'patient') return
    // One recording at a time: with one running already, open it instead of starting another.
    if (!active) start(patient.id, kind, custom)
    router.replace('/workout/record')
  }

  return (
    <Screen back title={t('ind.wkChoose')} ground="home">
      <Card>
        {WORKOUT_KINDS.map((k, i) => (
          <Pressable key={k.key} accessibilityRole="button" accessibilityLabel={t(kindKey(k.key))}
            onPress={() => (k.key === 'other' ? setOther(true) : begin(k.key, null))}
            style={[styles.row, i > 0 ? styles.rule : null]}>
            <View style={styles.icon}>
              <Ionicons name={k.icon} size={24} color={theme.brand.tintText} />
            </View>
            <Body weight="600" style={{ flex: 1 }}>{t(kindKey(k.key))}</Body>
            <ForwardChevron size={16} color={iOS.tertiaryLabel} />
          </Pressable>
        ))}
      </Card>
      {other ? (
        <Card>
          <View style={{ gap: 12 }}>
            <Input label={t('ind.wkOtherName')} value={name} onChangeText={setName} maxLength={CUSTOM_NAME_MAX}
              autoFocus autoCapitalize="sentences" returnKeyType="go"
              onSubmitEditing={() => { if (name.trim()) begin('other', name) }} />
            <Footnote color={iOS.secondaryLabel}>{t('ind.wkOtherHint')}</Footnote>
            <Button fullWidth icon="play" disabled={!name.trim()} onPress={() => begin('other', name)}>{t('ind.wkStart')}</Button>
          </View>
        </Card>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12, minHeight: TOUCH.min },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  icon: {
    width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: iOS.fillSecondary,
  },
})
