import FontAwesome from '@expo/vector-icons/FontAwesome'
import Ionicons from '@expo/vector-icons/Ionicons'
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native'
import { useFonts } from 'expo-font'
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold } from '@expo-google-fonts/geist'
import { IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic'
// The editorial voice. Rationed to one hero line per screen and one emotional
// word per card — see components/ui/Editorial.tsx, the only place it is set.
import {
  PlayfairDisplay_400Regular, PlayfairDisplay_400Regular_Italic, PlayfairDisplay_500Medium,
} from '@expo-google-fonts/playfair-display'
// The brand board's face, for the wordmark and onboarding headlines only.
import { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold } from '@expo-google-fonts/poppins'
import { nativeHeader } from '../components/ui/nativeHeader'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect } from 'react'
import { View, ActivityIndicator, Text, TextInput, Platform } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { AndroidKeyboard } from '../components/ui/AndroidSafe'
import { vars } from 'nativewind'
import { theme } from '../lib/theme'
import { tailwindVars, applyWebRootVars } from '../theme/tailwind'
import '../global.css'

import { useColorScheme } from '@/components/useColorScheme'
import { AuthGuard } from '../components/AuthGuard'
import { Colors } from '../constants/Colors'
import { useSettingsStore } from '../stores/settingsStore'
import { bootstrapDirection } from '../lib/i18n'
import { LANG } from '../lib/locale'
import { WEB_DIRECTION } from '../lib/direction'
import { installLogCapture } from '../lib/diagnostics'
import { FONT, MAX_TEXT_SCALE } from '../constants/design'
import { UrgentAlertHost } from '../components/caregiver/UrgentAlertHost'
import { LaunchIntro } from '../components/brand/LaunchIntro'

/** Every Tailwind class colour, filled from the active theme (theme/tailwind.ts). */
const THEME_VARS = vars(tailwindVars(theme))
if (Platform.OS === 'web') applyWebRootVars(theme)

// Set layout direction BEFORE anything creates styles. React Native Web bakes
// logical props (marginStart/marginEnd) down to physical left/right at
// StyleSheet.create time using I18nManager.isRTL, and that runs on module load
// — an effect is far too late. Without this, Arabic rendered with every inset
// on the wrong edge.
bootstrapDirection()

// Capture console logs for remote diagnostics as early as possible.
installLogCapture()

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router'

export const unstable_settings = {
  initialRouteName: '(auth)',
}

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync()

// Custom light theme based on Prevelet colors
const PreveletLightTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.primary,
    background: Colors.background,
    card: Colors.card,
    text: Colors.text,
    border: Colors.border,
  },
}

// Custom dark theme based on Prevelet colors
const PreveletDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: Colors.accent,
    background: Colors.dark.background,
    card: Colors.dark.card,
    text: Colors.dark.text,
    border: Colors.dark.border,
  },
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    // Prevelet brand type (Phase 7 / Phase 8).
    // Latin: Inter stands in for Avenir Next LT Pro (pending licensing) — see
    // constants/design.ts FONT for the single swap point.
    // Arabic: IBM Plex Sans Arabic (founder, 14 Dec 2026), one font per weight.
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
    // English app text (founder's handoff, 15 Nov 2026).
    Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold,
    // Arabic app text (founder, 14 Dec 2026, Q20).
    IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_600SemiBold,
    PlayfairDisplay_400Regular, PlayfairDisplay_400Regular_Italic, PlayfairDisplay_500Medium,
    Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold,
    ...FontAwesome.font,
    ...Ionicons.font,
  })

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error
  }, [error])

  // The native splash is hidden by LaunchIntro on its first painted frame,
  // which matches the splash exactly, so the handoff can't be seen.
  if (!loaded) {
    // Show loading indicator instead of null (prevents white screen on web).
    // On the splash's ground, so the web build leads into the intro too.
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand.ink }}>
        <ActivityIndicator size="large" color={theme.brand.onInk} />
      </View>
    )
  }

  return <RootLayoutNav />
}

function RootLayoutNav() {
  const colorScheme = useColorScheme()
  const largeText = useSettingsStore((s) => s.largeText)
  const highContrast = useSettingsStore((s) => s.highContrast)
  // The language is fixed per launch (lib/locale.ts reads it before anything
  // draws, and a change restarts the app). Keep the settings store in step so
  // anything reading it agrees.
  const storeLanguage = useSettingsStore((s) => s.language)
  const setStoreLanguage = useSettingsStore((s) => s.setLanguage)
  useEffect(() => { if (storeLanguage !== LANG) setStoreLanguage(LANG) }, [storeLanguage, setStoreLanguage])

  // Accessibility + script support.
  //
  // Text scaling (Phase 8, non-negotiable baseline): every screen supports the
  // OS text-size setting to AT LEAST 200% without breaking layout. The cap was
  // 1.4 (140%), which silently violated that for anyone who never found the
  // in-app toggle. MAX_TEXT_SCALE is the floor; the toggle lifts it entirely.
  //
  // Script: Arabic renders in IBM Plex Sans Arabic; components/ui/Text.tsx picks
  // the font for each weight, since a named font ignores fontWeight. LATIN TAKES
  // NO FAMILY AT ALL — design system v2 is built on SF Pro via Dynamic Type, and the way
  // to get SF Pro on iOS is to name no family and let the platform resolve its
  // own UI face. Naming one (the previous Inter stand-in) is exactly what
  // breaks Dynamic Type and the accessibility sizes, which is why the system
  // warns about it on the type page. Playfair is set by Editorial.tsx alone.
  useEffect(() => {
    const T = Text as any
    const TI = TextInput as any
    const family = LANG === 'ar' ? FONT.ARABIC.regular : FONT.SYSTEM
    T.defaultProps = T.defaultProps || {}
    TI.defaultProps = TI.defaultProps || {}
    T.defaultProps.allowFontScaling = true
    TI.defaultProps.allowFontScaling = true
    T.defaultProps.maxFontSizeMultiplier = largeText ? undefined : MAX_TEXT_SCALE
    TI.defaultProps.maxFontSizeMultiplier = largeText ? undefined : MAX_TEXT_SCALE
    T.defaultProps.style = largeText
      ? { fontFamily: family, fontSize: undefined }
      : { fontFamily: family }
    TI.defaultProps.style = { fontFamily: family }
  }, [largeText])

  return (
    <ThemeProvider value={colorScheme === 'dark' ? PreveletDarkTheme : PreveletLightTheme}>
      <View {...WEB_DIRECTION} style={[{ flex: 1 }, THEME_VARS]} className={highContrast ? 'bg-white' : undefined}>
        {/* Android draws edge-to-edge, so its window no longer shrinks for the keyboard:
            this does it for every screen (iOS adjusts its scroll views itself). */}
        <AndroidKeyboard>
        <AuthGuard>
          <Stack>
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen name="(patient)" options={{ headerShown: false }} />
            <Stack.Screen name="(caregiver)" options={{ headerShown: false }} />
            <Stack.Screen name="admin" options={{ headerShown: false }} />
            <Stack.Screen name="vital/[type]" options={nativeHeader()} />
            <Stack.Screen name="vitals" options={nativeHeader()} />
            <Stack.Screen name="activity" options={nativeHeader()} />
            <Stack.Screen name="sleep" options={nativeHeader()} />
            <Stack.Screen name="sleep-planner" options={nativeHeader()} />
            {/* Workouts (founder's workout PDF, 21 Dec 2026). */}
            <Stack.Screen name="workout/choose" options={nativeHeader()} />
            <Stack.Screen name="workout/record" options={nativeHeader()} />
            <Stack.Screen name="workout/summary" options={nativeHeader()} />
            <Stack.Screen name="workout/add" options={nativeHeader()} />
            <Stack.Screen name="workout/history" options={nativeHeader()} />
            <Stack.Screen name="workout/[id]" options={nativeHeader()} />
            <Stack.Screen name="delete-account" options={nativeHeader()} />
            {/* Detail screens push OVER the tab bar from here. They used to be
                hidden tabs, and iOS's native tab bar can't navigate to a hidden
                tab — tapping a patient card silently did nothing. */}
            <Stack.Screen name="patient/[id]" options={nativeHeader()} />
            <Stack.Screen name="person/[id]/[section]" options={nativeHeader()} />
            <Stack.Screen name="care-reminders" options={nativeHeader()} />
            <Stack.Screen name="clinical/[id]" options={nativeHeader()} />
            <Stack.Screen name="thresholds/[id]" options={nativeHeader()} />
            <Stack.Screen name="insights" options={nativeHeader()} />
            <Stack.Screen name="care" options={nativeHeader()} />
            <Stack.Screen name="medications" options={nativeHeader()} />
            <Stack.Screen name="tasks" options={nativeHeader()} />
            {/* Individual experience V1 — pushed over the tab bar, real iOS bar. */}
            <Stack.Screen name="medical/glucose" options={nativeHeader()} />
            <Stack.Screen name="medical/observations" options={nativeHeader()} />
            <Stack.Screen name="medical/labs" options={nativeHeader()} />
            <Stack.Screen name="medical/lab/[id]" options={nativeHeader()} />
            <Stack.Screen name="medical/lab-entry" options={nativeHeader()} />
            <Stack.Screen name="medical/visits" options={nativeHeader()} />
            <Stack.Screen name="medical/export" options={nativeHeader()} />
            <Stack.Screen name="medical/medications" options={nativeHeader()} />
            <Stack.Screen name="reminder/new" options={nativeHeader()} />
            <Stack.Screen name="reminder/[id]" options={nativeHeader()} />
            <Stack.Screen name="checkins/daily" options={nativeHeader()} />
            <Stack.Screen name="checkins/monthly" options={nativeHeader()} />
            <Stack.Screen name="checkins/review" options={nativeHeader()} />
            <Stack.Screen name="checkins/review-result" options={nativeHeader()} />
            <Stack.Screen name="checkins/reviews" options={nativeHeader()} />
            <Stack.Screen name="checkins/summary" options={nativeHeader()} />
            <Stack.Screen name="account/[section]" options={nativeHeader()} />
            <Stack.Screen name="notifications" options={nativeHeader()} />
            <Stack.Screen name="bracelet" options={{ headerShown: false, gestureEnabled: false }} />
            <Stack.Screen name="membership" options={{ headerShown: false, gestureEnabled: false }} />
            <Stack.Screen name="legal/accept" options={{ headerShown: false, gestureEnabled: false }} />
            <Stack.Screen name="band-test" options={{ headerShown: true, title: 'Band Test' }} />
          </Stack>
          {/* Urgent caregiver alerts (falls, SOS) reach every screen. */}
          <UrgentAlertHost />
        </AuthGuard>
        </AndroidKeyboard>
        {/* Android: dark status-bar icons on the light screens. Without this they stay
            white after the launch intro (its own StatusBar) and the clock is unreadable. */}
        {Platform.OS === 'android' ? <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} /> : null}
        {/* Opening transition, once per cold start, over everything but the
            urgent-alert Modal. */}
        <LaunchIntro />
      </View>
    </ThemeProvider>
  )
}
