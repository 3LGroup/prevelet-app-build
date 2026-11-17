import React from 'react'
import { View, Pressable } from 'react-native'
import { Text } from './Text'
import { Ionicons } from '@expo/vector-icons'
import { cn } from '../../lib/utils'
import { theme } from '../../lib/theme'
import { t as tr } from '../../lib/i18n'
import { RTL_TEXT } from '../../lib/direction'

// Dropdown-first / tap-to-select time picker for medication schedules.
// Elderly-friendly: no typing — users tap preset time-of-day chips. Selected
// values are stored as "HH:MM" 24h strings (matching the medications.times[] schema).

export interface TimeChipsProps {
  label?: string
  helperText?: string
  /** Selected times as "HH:MM" strings */
  value: string[]
  onChange: (times: string[]) => void
  className?: string
}

const PRESETS: { label: string; sub: string; value: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: tr('common.timeMorning'), sub: tr('common.timeAm', { time: '8:00' }), value: '08:00', icon: 'sunny-outline' },
  { label: tr('common.timeNoon'), sub: tr('common.timePm', { time: '12:00' }), value: '12:00', icon: 'partly-sunny-outline' },
  { label: tr('common.timeAfternoon'), sub: tr('common.timePm', { time: '3:00' }), value: '15:00', icon: 'cafe-outline' },
  { label: tr('common.timeEvening'), sub: tr('common.timePm', { time: '6:00' }), value: '18:00', icon: 'restaurant-outline' },
  { label: tr('common.timeNight'), sub: tr('common.timePm', { time: '9:00' }), value: '21:00', icon: 'moon-outline' },
  { label: tr('common.timeBedtime'), sub: tr('common.timePm', { time: '10:00' }), value: '22:00', icon: 'bed-outline' },
]

export function TimeChips({ label, helperText, value, onChange, className }: TimeChipsProps) {
  const toggle = (time: string) => {
    if (value.includes(time)) {
      onChange(value.filter((t) => t !== time))
    } else {
      onChange([...value, time].sort())
    }
  }

  return (
    <View className={className}>
      {label ? (
        <Text className="text-base font-medium text-text mb-2" style={RTL_TEXT}>{label}</Text>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {PRESETS.map((p) => {
          const selected = value.includes(p.value)
          return (
            <Pressable
              key={p.value}
              onPress={() => toggle(p.value)}
              className={cn(
                'flex-row items-center px-4 rounded-card border-2 min-h-12',
                selected ? 'bg-primary/10 border-primary' : 'bg-card dark:bg-dark-card border-border dark:border-dark-border'
              )}
              style={{ paddingVertical: 10 }}
            >
              <Ionicons
                name={p.icon}
                size={18}
                color={selected ? theme.text.primary : theme.text.secondary}
                style={{ marginEnd: 8 }}
              />
              <View>
                <Text className={cn('text-base font-semibold', selected ? 'text-primary dark:text-dark-tint' : 'text-text')} style={RTL_TEXT}>
                  {p.label}
                </Text>
                <Text className="text-sm text-muted-foreground dark:text-dark-ink-dim" style={RTL_TEXT}>{p.sub}</Text>
              </View>
              {selected && (
                <Ionicons name="checkmark-circle" size={18} color={theme.text.primary} style={{ marginStart: 8 }} />
              )}
            </Pressable>
          )
        })}
      </View>
      {helperText ? (
        <Text className="text-base text-muted-foreground dark:text-dark-ink-dim mt-2" style={RTL_TEXT}>{helperText}</Text>
      ) : null}
    </View>
  )
}

export default TimeChips
