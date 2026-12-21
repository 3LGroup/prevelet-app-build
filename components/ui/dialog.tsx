import React from 'react'
import { View, Modal, Pressable, ScrollView, Platform } from 'react-native'
import { Text } from './Text'
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context'
import { cn } from '../../lib/utils'
import { Ionicons } from '@expo/vector-icons'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { RTL_TEXT } from '../../lib/direction'
import { AndroidKeyboard } from './AndroidSafe'

export interface DialogProps {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  className?: string
}

export function Dialog({ open, onClose, children, className }: DialogProps) {
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <AndroidKeyboard>
      <Pressable
        className="flex-1 justify-center items-center p-4"
        style={{ backgroundColor: theme.surface.scrim }}
        onPress={onClose}
      >
        <Pressable
          className={cn(
            'bg-popover dark:bg-dark-card rounded-card w-full max-w-md',
            className
          )}
          onPress={(e) => e.stopPropagation()}
        >
          {children}
        </Pressable>
      </Pressable>
      </AndroidKeyboard>
    </Modal>
  )
}

export interface DialogHeaderProps {
  children: React.ReactNode
  onClose?: () => void
  className?: string
}

export function DialogHeader({ children, onClose, className }: DialogHeaderProps) {
  return (
    <View className={cn('flex-row items-center justify-between p-4 border-b border-border dark:border-dark-border', className)}>
      <View className="flex-1">
        {children}
      </View>
      {onClose && (
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          className="min-h-11 min-w-11 items-center justify-center"
        >
          <Ionicons name="close" size={24} color={theme.text.secondary} />
        </Pressable>
      )}
    </View>
  )
}

export interface DialogTitleProps {
  children: React.ReactNode
  className?: string
}

export function DialogTitle({ children, className }: DialogTitleProps) {
  return (
    <Text className={cn('text-xl font-bold text-text', className)} style={RTL_TEXT}>
      {children}
    </Text>
  )
}

export interface DialogDescriptionProps {
  children: React.ReactNode
  className?: string
}

export function DialogDescription({ children, className }: DialogDescriptionProps) {
  return (
    <Text className={cn('text-base text-muted-foreground dark:text-dark-ink-dim mt-1', className)} style={RTL_TEXT}>
      {children}
    </Text>
  )
}

export interface DialogContentProps {
  children: React.ReactNode
  className?: string
}

export function DialogContent({ children, className }: DialogContentProps) {
  return (
    // Padding on the content, not the scroll view: in Arabic, iOS offset a padded scroll view's
    // content by the padding, so fields touched one edge (founder, 21 Dec 2026, Edit Profile).
    <ScrollView className={className} contentContainerClassName="p-4">
      {children}
    </ScrollView>
  )
}

export interface DialogFooterProps {
  children: React.ReactNode
  className?: string
}

export function DialogFooter({ children, className }: DialogFooterProps) {
  return (
    <View className={cn('flex-row justify-end gap-3 p-4 border-t border-border dark:border-dark-border', className)}>
      {children}
    </View>
  )
}

// Full-screen dialog for mobile
export interface FullScreenDialogProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
}

export function FullScreenDialog({ open, onClose, title, children }: FullScreenDialogProps) {
  return (
    <Modal
      visible={open}
      animationType="slide"
      // iOS: a native page sheet (swipe down to dismiss), which also keeps
      // the header clear of the status bar and Dynamic Island.
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={onClose}
    >
      {/* A Modal is its own native root: without a provider here the
          SafeAreaView below reads zero insets. */}
      <SafeAreaProvider>
      <SafeAreaView className="flex-1 bg-background dark:bg-dark-bg">
      <AndroidKeyboard>
        <View className="flex-row items-center justify-between p-4 border-b border-border dark:border-dark-border bg-card dark:bg-dark-card">
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('close')}
            className="min-h-11 min-w-11 items-center justify-center"
          >
            <Ionicons name="close" size={28} color={theme.text.primary} />
          </Pressable>
          <Text className="text-xl font-bold text-text" style={RTL_TEXT}>
            {title}
          </Text>
          <View className="min-w-11" />
        </View>
        <ScrollView className="flex-1">
          {children}
        </ScrollView>
      </AndroidKeyboard>
      </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}

export default Dialog
