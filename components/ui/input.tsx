import React, { forwardRef, useState } from 'react'
import { View, TextInputProps, Pressable, Platform } from 'react-native'
import { IS_RTL } from '../../lib/locale'
import { Text, TextInput } from './Text'
import { cn } from '../../lib/utils'
import { Ionicons } from '@expo/vector-icons'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { RTL_TEXT } from '../../lib/direction'

export interface InputProps extends TextInputProps {
  label?: string
  error?: string
  helperText?: string
  className?: string
  inputClassName?: string
  leftIcon?: keyof typeof Ionicons.glyphMap
  rightIcon?: keyof typeof Ionicons.glyphMap
  onRightIconPress?: () => void
  variant?: 'default' | 'filled' | 'outlined'
}

export const Input = forwardRef<TextInput, InputProps>(function Input({
  label,
  error,
  helperText,
  className,
  inputClassName,
  leftIcon,
  rightIcon,
  onRightIconPress,
  secureTextEntry,
  variant = 'default',
  onFocus,
  onBlur,
  ...props
}, ref) {
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const isPassword = secureTextEntry !== undefined

  const variantStyles = {
    default: cn(
      'bg-field rounded-md',
      error
        ? 'bg-destructive/5'
        : isFocused
          ? 'bg-field-focus'
          : ''
    ),
    filled: cn(
      'bg-field rounded-md',
      error
        ? 'bg-destructive/5'
        : isFocused
          ? 'bg-field-focus'
          : ''
    ),
    outlined: cn(
      'bg-field rounded-md',
      error
        ? 'bg-destructive/5'
        : isFocused
          ? 'bg-field-focus'
          : ''
    ),
  }

  return (
    <View className={cn('w-full', className)}>
      {label ? (
        <Text className={cn(
          'text-sm font-medium mb-2',
          error ? 'text-destructive' : 'text-muted-foreground dark:text-dark-ink-dim'
        )} style={RTL_TEXT}>
          {label}
        </Text>
      ) : null}
      <View
        className={cn(
          'flex-row items-center',
          variantStyles[variant],
        )}
        // A soft indigo ring marks the focused field — calmer than a fill
        // change alone, and visible without relying on colour contrast. At rest the
        // field keeps the theme's thin border (founder's sheet: "consistent borders").
        // Her single-line field: 52 pt high, 16 pt text (15 Nov 2026 handoff).
        style={{
          minHeight: 52, borderRadius: 16, borderWidth: 1.5,
          borderColor: error ? tintAlpha(0.35, theme.status.redText) : isFocused ? tintAlpha(0.55) : theme.surface.separator,
        }}
      >
        {leftIcon ? (
          <View className="pl-4">
            <Ionicons
              name={leftIcon}
              size={22}
              color={error ? theme.status.red : isFocused ? theme.text.primary : theme.text.secondary}
            />
          </View>
        ) : null}
        <TextInput
          ref={ref}
          className={cn(
            'flex-1 text-base text-text px-4 py-3',
            inputClassName
          )}
          // 16 pt field text (her Forms rule); the theme's text-base is the 17 pt body size.
          style={{ fontSize: 16 }}
          placeholderTextColor={theme.text.secondary}
          secureTextEntry={isPassword ? !isPasswordVisible : false}
          accessible={true}
          accessibilityLabel={label || props.placeholder}
          accessibilityHint={helperText}
          accessibilityState={{
            disabled: props.editable === false,
          }}
          {...props}
          onFocus={(e) => {
            setIsFocused(true)
            onFocus?.(e)
          }}
          onBlur={(e) => {
            setIsFocused(false)
            onBlur?.(e)
          }}
        />
        {isPassword && (
          <Pressable
            onPress={() => setIsPasswordVisible(!isPasswordVisible)}
            className="pr-4 min-h-12 min-w-12 items-center justify-center"
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={isPasswordVisible ? t('common.hidePassword') : t('common.showPassword')}
          >
            <Ionicons
              name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'}
              size={22}
              color={isFocused ? theme.text.primary : theme.text.secondary}
            />
          </Pressable>
        )}
        {rightIcon && !isPassword && (
          <Pressable
            onPress={onRightIconPress}
            className="pe-4 min-h-12 min-w-12 items-center justify-center"
            disabled={!onRightIconPress}
            accessibilityRole="button"
            accessibilityLabel={label || props.placeholder}
          >
            <Ionicons
              name={rightIcon}
              size={22}
              color={isFocused ? theme.text.primary : theme.text.secondary}
            />
          </Pressable>
        )}
      </View>
      {error ? (
        <View className="flex-row items-center mt-2">
          <Ionicons name="alert-circle" size={16} color={theme.status.red} />
          <Text className="text-base text-destructive ms-1" style={RTL_TEXT}>
            {error}
          </Text>
        </View>
      ) : null}
      {helperText && !error ? (
        <Text className="text-base text-muted-foreground dark:text-dark-ink-dim mt-2" style={RTL_TEXT}>
          {helperText}
        </Text>
      ) : null}
    </View>
  )
})

export default Input
