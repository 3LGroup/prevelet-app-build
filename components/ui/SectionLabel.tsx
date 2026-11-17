import React from 'react'
import { StyleSheet } from 'react-native'
import { Text } from './Text'
import { iOS } from './ios'
import { RTL_TEXT } from '../../lib/direction'

/**
 * iOS grouped-list section header — 13pt, secondary label, letter-spaced.
 * Sits above a ListSection/Card group (e.g. "TODAY'S OVERVIEW", "VITALS").
 */
export function SectionLabel({ children, className }: { children: string; className?: string }) {
  return <Text style={[RTL_TEXT, styles.label]} className={className}>{children.toUpperCase()}</Text>
}

const styles = StyleSheet.create({
  label: { color: iOS.secondaryLabel, fontSize: 14, fontWeight: '400', letterSpacing: 0.5, marginStart: 16, marginBottom: 7, marginTop: 8 },
})

export default SectionLabel
