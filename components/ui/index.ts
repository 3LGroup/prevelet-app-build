// Core UI Components
export { Button } from './button'
export type { ButtonProps } from './button'

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, SectionCard } from './card'
export type { CardProps, SectionCardProps } from './card'

export { Badge, RiskBadge, SeverityBadge, TierBadge, TierBadgeExtended } from './badge'
export type { BadgeProps, RiskBadgeProps, SeverityBadgeProps, TierBadgeProps, TierBadgeExtendedProps } from './badge'

export { Input } from './input'
export type { InputProps } from './input'

export { SectionLabel } from './SectionLabel'

// Apple-native (iOS HIG) design system
export { iOS, type, spacing, radius } from './ios'
export { iOS as iOSTokens, type as iOSType, radius as iOSRadius, spacing as iOSSpacing } from './ios'
export { AppText, LargeTitle, Title1, Title2, Title3, Headline, Body, Callout, Subhead, Footnote, Caption, SecondaryText } from './Text'
export { Screen } from './Screen'
export { ListSection, Row } from './List'
export { Columns, Split } from './Grid'

export { Select } from './select'
export type { SelectProps, SelectOption } from './select'

export { TimeChips } from './TimeChips'
export type { TimeChipsProps } from './TimeChips'

export {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogFooter,
  FullScreenDialog
} from './dialog'
export type {
  DialogProps,
  DialogHeaderProps,
  DialogTitleProps,
  DialogDescriptionProps,
  DialogContentProps,
  DialogFooterProps,
  FullScreenDialogProps
} from './dialog'

// ---- Prevelet Phase 8 ----
// Status presentation — never colour-alone (icon/dot carries hue, label navy).
export { StatusIndicator, StatusDot, severityToStatus, tierToStatus, STATUS_LABEL } from './StatusIndicator'
export type { StatusIndicatorProps, StatusDotProps } from './StatusIndicator'

// Alert presentation — leading-edge accent bar, never a full-bleed background.
export { AlertCard } from './AlertCard'
export type { AlertCardProps } from './AlertCard'

// Direction-aware navigation icons — mirror between RTL and LTR.
export { BackChevron, ForwardChevron, BackArrow, ForwardArrow } from './DirectionalIcon'
export type { DirectionalIconProps } from './DirectionalIcon'

// ── Design System v2 ────────────────────────────────────────────────────────
// The three places brand character is allowed to live: the editorial serif,
// the Aura, and the custom wellness widgets. Everything else is Apple's
// semantics tinted Prevelet Indigo. See docs/design-system-v2.md.
export { Aura, AuraBackdrop, ScreenGround } from './Aura'
export type { AuraProps } from './Aura'
export { Glass, GlassGroup, hasNativeLiquidGlass } from './Material'
export type { GlassProps } from './Material'
export { BalanceGauge, Ring, Progress } from './Gauge'
export type { BalanceGaugeProps } from './Gauge'
export { EditorialHero, EditorialWord } from './Editorial'
export { NativeButton } from './NativeButton'
export { NumberWheel, OptionalNumberWheel, Segmented, DateWheel, DateTimeWheel, NativeChart, MenuPicker } from './NativeControls'
export type { NumberWheelProps, ChartPoint } from './NativeControls'
export type { NativeButtonProps } from './NativeButton'
export { GradientFill } from './GradientFill'
export type { GradientKind } from './GradientFill'
export { GlassIconButton } from './GlassIconButton'
export { BarButton } from './BarButton'
