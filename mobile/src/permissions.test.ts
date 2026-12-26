import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('says why it asks for the camera and, for a story filmed with sound, the microphone, in both languages (iOS ends an app that has no text)', () => {
  const config = readFileSync(join(__dirname, '../app.config.ts'), 'utf8');
  const [en, de] = [config.slice(0, config.indexOf('locales: {')), config.slice(config.indexOf('locales: {'))];
  for (const [part, story] of [
    [en, /for a story|for your stories/],
    [de, /für .*Stor/],
  ] as const)
    for (const key of ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription']) expect(part.match(new RegExp(`${key}: '([^']+)'`))?.[1]).toMatch(story);
});
