import { describe, expect, it } from 'vitest';
import { widgetLang } from './widgetLang';

describe('widgetLang', () => {
  it('follows the app setting first', () => {
    expect(widgetLang({ 'prost:settings': JSON.stringify({ lang: 'de' }) }, 'en-US')).toBe('de');
    expect(widgetLang({ 'prost:settings': JSON.stringify({ lang: 'en' }) }, 'de-DE')).toBe('en');
  });

  it('else the phone language, like the page', () => {
    expect(widgetLang({}, 'de-AT')).toBe('de');
    expect(widgetLang({ 'prost:settings': JSON.stringify({ sound: true }) }, 'fr-FR')).toBe('en');
    expect(widgetLang({ 'prost:settings': '{broken' }, 'de-DE')).toBe('de');
    expect(widgetLang({}, undefined)).toBe('en');
  });
});
