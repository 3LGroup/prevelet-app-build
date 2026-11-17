import React from 'react'
import { View } from 'react-native'
import { PatientTaskManager } from '../components/patient'
import { useResponsive } from '../hooks'
import { ScreenGround } from '../components/ui/Aura'

// Pushed over the tabs from Home / Profile, with the native navigation bar
// (nativeHeader in app/_layout); the manager sets the title and Add button.
export default function TasksScreen() {
  const { isWide } = useResponsive()
  return (
    <ScreenGround>
      <View style={isWide ? { flex: 1, width: '100%', maxWidth: 820, alignSelf: 'center' } : { flex: 1 }}>
        <PatientTaskManager />
      </View>
    </ScreenGround>
  )
}
