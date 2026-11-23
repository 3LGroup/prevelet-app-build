/**
 * Strings for My Care Circle, switching between My Health and the people you care
 * for (Nov 2026 item 3, File 01 §09). English and Arabic, key for key. Read with
 * t('sw.<name>').
 */
export const en: Record<string, string> = {
  'sw.circle': 'My Care Circle',
  'sw.caregiving': 'People you care for',
  'sw.currentA11y': '{name}, current',
  'sw.switchA11y': 'Switch profile. Now showing {name}',
  'sw.loadFailed': "Couldn't load the people you care for.",
  'sw.careForSomeoneSub': "Follow someone else's health with this same account, using their invitation code. Your own health record stays as it is.",
  'sw.toMyHealthA11y': 'Switch to My Health',
  'sw.toCaregivingA11y': 'Switch to caring for others',
  'sw.startCaringA11y': 'Switch to caring for someone. Add a person with their code',
}

export const ar: Record<string, string> = {
  'sw.circle': 'دائرة رعايتي',
  'sw.caregiving': 'الأشخاص الذين تعتني بهم',
  'sw.currentA11y': '{name}، المعروض حاليًا',
  'sw.switchA11y': 'تبديل الملف. المعروض الآن: {name}',
  'sw.loadFailed': 'تعذّر تحميل الأشخاص الذين تعتني بهم.',
  'sw.careForSomeoneSub': 'تابع صحة شخص آخر بالحساب نفسه باستخدام رمز الدعوة الخاص به. يبقى سجلك الصحي كما هو.',
  'sw.toMyHealthA11y': 'التبديل إلى صحتي',
  'sw.toCaregivingA11y': 'التبديل إلى رعاية الآخرين',
  'sw.startCaringA11y': 'التبديل إلى رعاية شخص. أضف شخصًا باستخدام رمزه',
}
