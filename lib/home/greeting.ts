/**
 * The Home greeting, the same at every hour on both Homes: "Hello, {name}." /
 * "مرحبا، {name}." (founder, 23 Nov 2026: "Hello Alex to keep it easier and
 * simpler, and even in Arabic only مرحبا. It would be better than the changing
 * sentence in the morning and the night"). Shown in-app only, never as a push.
 * The preferred name is used, not the legal name.
 */
import { t } from '../i18n'

export function homeGreeting(preferredName: string | null | undefined): string {
  const name = preferredName?.trim()
  return name ? t('ind.greeting', { name }) : t('ind.greetingNoName')
}
