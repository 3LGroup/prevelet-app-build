/**
 * The Home greeting, the same at every hour on both Homes: "Hello, {name}." /
 * "مرحبا، {name}." (founder, 23 Nov 2026: "Hello Alex to keep it easier and
 * simpler, and even in Arabic only مرحبا. It would be better than the changing
 * sentence in the morning and the night"). Shown in-app only, never as a push.
 * The preferred name, else the registered name exactly as entered (14 Dec 2026, Q18):
 * greetingName() in lib/actor.ts.
 */
import { t } from '../i18n'

export function homeGreeting(who: string | null | undefined): string {
  const name = who?.trim()
  return name ? t('ind.greeting', { name }) : t('ind.greetingNoName')
}
