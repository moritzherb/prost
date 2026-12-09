/*
 * The language the iOS widget shows: the app's own setting (the page's "prost:settings"), else the
 * phone's language, as the page itself decides (src/i18n: German if the phone is German).
 */
export function widgetLang(saved: Record<string, string>, phone: string | undefined): 'en' | 'de' {
  try {
    const lang = (JSON.parse(saved['prost:settings'] ?? 'null') as { lang?: unknown } | null)?.lang;
    if (lang === 'en' || lang === 'de') return lang;
  } catch {
    /* a damaged setting: the phone's language */
  }
  return /^de\b/i.test(phone ?? '') ? 'de' : 'en';
}
