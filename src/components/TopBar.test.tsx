import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import TopBar from './TopBar';

it('a top bar without a title is no heading: the screen has its own', () => {
  expect(renderToStaticMarkup(<TopBar title="Room" />)).toMatch(/<h1[^>]*>Room<\/h1>/);
  expect(renderToStaticMarkup(<TopBar onBack={() => {}} />)).not.toContain('<h1');
});
