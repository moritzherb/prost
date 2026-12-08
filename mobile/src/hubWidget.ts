import { Platform } from 'react-native';
import { widgetLang } from './widgetLang';

let shown: string | null = null;

/**
 * Keep the iOS Hub widget in the app's language. Only when it changes: every update reloads the
 * widget, and iOS limits how often a widget may reload.
 */
export function syncHubWidget(saved: Record<string, string>) {
  if (Platform.OS !== 'ios') return;
  const lang = widgetLang(saved, Intl.DateTimeFormat().resolvedOptions().locale);
  if (lang === shown) return;
  shown = lang;
  // Loaded only on iOS: Android has its own widget (plugins/withHubLinks.js).
  void import('../widgets/HubWidget')
    .then((m) => m.default.updateSnapshot({ lang }))
    .catch(() => {
      shown = null;
    });
}
