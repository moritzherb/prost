import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameDefinition } from '../games/types';
import { AppProvider, useApp } from '../state/AppState';
import { fire, phone, show, type FakeNode } from '../testDom';
import CrewSheet from './CrewSheet';

const bus = { id: 'bus-driver', minPlayers: 2 } as GameDefinition;
let names: string[] = [];
let colours: string[] = [];
function Names() {
  const { players } = useApp();
  names = players.map((p) => p.name);
  colours = players.map((p) => p.color);
  return null;
}
const body = () => document.body as unknown as FakeNode;
const field = () => body().querySelector('.add-player-input')!;
/** Types over what is in the field, as the browser reports it. */
const write = (text: string) => {
  const el = field();
  const props = Object.entries(el).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
  el.value = text;
  fire(el, 'x');
  return props.onChange({ target: { value: text } });
};
const { act } = await import('react');
const type = (text: string) => act(async () => void write(text));
const send = () => fire(body().querySelector('.add-player')!, 'submit');

const open = (game?: GameDefinition) =>
  show(
    <AppProvider>
      <Names />
      <CrewSheet game={game} open onClose={() => {}} />
    </AppProvider>,
  );

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  localStorage.setItem('prost:players', JSON.stringify([['Lisa', '#ff8a3d'], ['Sebi', '#ffc83d'], ['Vincent', '#6b95ff']].map(([name, color], i) => ({ id: `p${i}`, name, avatar: '🦄', color }))));
});
afterEach(() => vi.useRealTimers());

describe('the crew window in a game', () => {
  it('has no text between the field and the players', async () => {
    const s = await open(bus);
    expect(s.text()).not.toMatch(/New players join/);
    await s.close();
  });

  it('a press on a player brings the name into the field, and the field changes it', async () => {
    const s = await open(bus);
    s.tap('Rename Sebi');
    expect(field().getAttribute('value') ?? field().value).toBe('Sebi');
    await type('Sebastian');
    send();
    expect(names).toEqual(['Lisa', 'Sebastian', 'Vincent']);
    // Then it is the field for a new player again.
    await type('Mia');
    send();
    expect(names).toEqual(['Lisa', 'Sebastian', 'Vincent', 'Mia']);
    await s.close();
  });

  it('a name someone else has, or none, changes nothing', async () => {
    const s = await open(bus);
    s.tap('Rename Sebi');
    await type('lisa');
    send();
    expect(names).toEqual(['Lisa', 'Sebi', 'Vincent']);
    expect(s.text()).toMatch(/Already playing/);
    await type('  ');
    send();
    expect(names).toEqual(['Lisa', 'Sebi', 'Vincent']);
    await s.close();
  });

  it('another player pressed, or the keyboard put away, keeps the name typed', async () => {
    const s = await open(bus);
    s.tap('Rename Sebi');
    await type('Sebastian');
    s.tap('Rename Vincent');
    expect(names[1]).toBe('Sebastian');
    await type('Vinnie');
    fire(field(), 'focusout');
    expect(names).toEqual(['Lisa', 'Sebastian', 'Vinnie']);
    await s.close();
  });

  it('renames with the crew full too', async () => {
    const s = await open({ ...bus, maxPlayers: 3 } as GameDefinition);
    expect(field().hasAttribute('disabled')).toBe(true);
    s.tap('Rename Lisa');
    expect(field().hasAttribute('disabled')).toBe(false);
    await type('Liz');
    send();
    expect(names[0]).toBe('Liz');
    await s.close();
  });

  it('stands still while someone writes: nothing in it scrolls or makes room for the keyboard', async () => {
    const s = await open(bus);
    expect(field().closest('.crew-sheet')!.hasAttribute('data-still')).toBe(true);
    // The line for "Already playing" has its room before it is needed.
    expect(body().querySelector('.crew-sheet-line')).toBeTruthy();
    const css = readFileSync('src/styles/global.css', 'utf8');
    expect(css).toMatch(/\.crew-sheet-line \{[^}]*height: \d+px/);
    await s.close();
  });

  it('keeps as many as the game needs, and has no button for all', async () => {
    const s = await open(bus);
    expect(s.has('Remove Lisa')).toBe(true);
    expect(s.has('Remove everyone')).toBe(false);
    s.tap('Remove Lisa');
    await s.wait(300);
    expect(s.has('Remove Sebi')).toBe(false);
    await s.close();
  });
});

describe('the crew window from the home screen', () => {
  beforeEach(() => localStorage.setItem('prost:people', JSON.stringify([{ id: 'x1', name: 'Nora', avatar: '🐙', color: '#3ddc97', seen: 5 }])));

  it('takes people from your rooms, and gives them back when they are taken out', async () => {
    const s = await open();
    expect(s.text()).toMatch(/From your rooms/);
    s.tap(/Nora\+/);
    expect(names).toEqual(['Lisa', 'Sebi', 'Vincent', 'Nora']);
    // The place stays, or the buttons under it would jump.
    expect(s.text()).toMatch(/From your rooms/);
    s.tap('Remove Nora');
    await s.wait(300);
    expect(names).toEqual(['Lisa', 'Sebi', 'Vincent']);
    expect(s.has(/Nora\+/)).toBe(true);
    await s.close();
  });

  it('takes out the last one too, and everyone at once with a second tap', async () => {
    const s = await open();
    s.tap('Remove everyone');
    expect(names).toHaveLength(3);
    s.tap('Tap again to remove everyone');
    expect(names).toEqual([]);
    await type('Mia');
    send();
    s.tap('Remove Mia');
    await s.wait(300);
    expect(names).toEqual([]);
    await s.close();
  });

  it('changes a colour: from the circle in the field while a name is changed', async () => {
    const s = await open();
    expect(s.has('Change colour of Sebi')).toBe(false);
    s.tap('Rename Sebi');
    s.tap('Change colour of Sebi');
    expect(s.text()).toMatch(/Pick a colour for Sebi/);
    const pick = body().querySelectorAll('.avatar-choice').find((b) => b.getAttribute('aria-checked') === 'false')!;
    fire(pick, 'click');
    s.tap('Choose');
    expect(colours[1]).not.toBe('#ffc83d');
    expect(names).toEqual(['Lisa', 'Sebi', 'Vincent']);
    await s.close();
  });
});
