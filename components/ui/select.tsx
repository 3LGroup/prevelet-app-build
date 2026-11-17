import React, { useState } from 'react'
import { View, Pressable, Modal, FlatList } from 'react-native'
import { Text } from './Text'
import { SafeAreaView } from 'react-native-safe-area-context'
import { cn } from '../../lib/utils'
import { Ionicons } from '@expo/vector-icons'
import { BRAND } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { RTL_TEXT } from '../../lib/direction'

export interface SelectOption {
  label: string
  value: string
}

export interface SelectProps {
  label?: string
  placeholder?: string
  options: SelectOption[]
  value?: string
  onChange?: (value: string) => void
  error?: string
  disabled?: boolean
  className?: string
}

export function Select({
  label,
  placeholder = t('common.selectAnOption'),
  options,
  value,
  onChange,
  error,
  disabled = false,
  className,
}: SelectProps) {
  const [isOpen, setIsOpen] = useState(false)

  const selectedOption = options.find(opt => opt.value === value)

  const handleSelect = (option: SelectOption) => {
    onChange?.(option.value)
    setIsOpen(false)
  }

  return (
    <View className={cn('w-full', className)}>
      {label ? (
        <Text className="text-sm font-medium text-muted-foreground dark:text-dark-ink-dim mb-2" style={RTL_TEXT}>
          {label}
        </Text>
      ) : null}
      <Pressable
        onPress={() => !disabled && setIsOpen(true)}
        className={cn(
          'flex-row items-center justify-between rounded-md min-h-14 px-4',
          error ? 'bg-destructive/5' : 'bg-muted dark:bg-dark-muted/40',
          disabled && 'opacity-50'
        )}
      >
        <Text
          className={cn(
            'text-lg',
            selectedOption ? 'text-text' : 'text-muted-foreground dark:text-dark-ink-dim'
          )}
         style={RTL_TEXT}>
          {selectedOption?.label || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={24} color={theme.text.secondary} />
      </Pressable>
      {error ? (
        <Text className="text-base text-destructive mt-1" style={RTL_TEXT}>
          {error}
        </Text>
      ) : null}

      <Modal
        visible={isOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsOpen(false)}
      >
        <Pressable
          className="flex-1"
          style={{ backgroundColor: theme.surface.scrim }}
          onPress={() => setIsOpen(false)}
        >
          <View className="flex-1" />
          <SafeAreaView className="bg-popover dark:bg-dark-card rounded-t-sheet">
            <View className="p-4">
              <View className="w-12 h-1 bg-muted dark:bg-dark-muted rounded-full self-center mb-4" />
              <Text className="text-xl font-semibold text-text text-center" style={RTL_TEXT}>
                {label || t('common.selectOption')}
              </Text>
            </View>
            <FlatList
              data={options}
              keyExtractor={(item) => item.value}
              className="max-h-80"
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => handleSelect(item)}
                  className={cn(
                    'px-6 py-4 flex-row items-center justify-between',
                    item.value === value && 'bg-primary/5'
                  )}
                >
                  <Text className={cn('text-lg', item.value === value ? 'text-primary dark:text-dark-tint font-semibold' : 'text-text')} style={RTL_TEXT}>{item.label}</Text>
                  {item.value === value && (
                    <Ionicons name="checkmark" size={24} color={BRAND.indigo} />
                  )}
                </Pressable>
              )}
            />
            <Pressable
              onPress={() => setIsOpen(false)}
              className="m-4 p-4 bg-muted dark:bg-dark-muted/40 rounded-md"
            >
              <Text className="text-lg font-semibold text-text text-center" style={RTL_TEXT}>
                Cancel
              </Text>
            </Pressable>
          </SafeAreaView>
        </Pressable>
      </Modal>
    </View>
  )
}

export default Select
