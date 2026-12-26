import { FakeNode } from '../testDom';
import { expect, it, vi } from 'vitest';
import { flyCopy, straightBox } from './cardFly';

it('a playing card flies as big as it lies on the table, whatever sizes its place there', () => {
  // On the table the card's place makes it 77 px wide; the copy flies outside of that place.
  const place = new FakeNode(1, 'BUTTON');
  const card = new FakeNode(1, 'DIV');
  card.className = 'pcard pcard-lg';
  card.offsetWidth = 77;
  place.appendChild(card);
  flyCopy(place as never, { left: 0, top: 0, width: 77, height: 108 } as DOMRect, { left: 100, top: 300, width: 96, height: 134 } as DOMRect);
  const copy = (document.body as unknown as FakeNode).querySelector('.card-fly')!;
  expect(copy.querySelector('.pcard')!.style['--cw']).toBe('77px');
});

it('a turned card starts from its own size, not from the bigger box round it', () => {
  vi.stubGlobal('DOMRect', class { constructor(public left: number, public top: number, public width: number, public height: number) {} });
  const card = Object.assign(new FakeNode(1, 'BUTTON'), { offsetWidth: 96, offsetHeight: 134 });
  // 13 degrees round, as the outer cards of three in a fan.
  card.getBoundingClientRect = () => ({ left: 100, top: 500, right: 224, bottom: 652, width: 124, height: 152, x: 100, y: 500 });
  expect({ ...straightBox(card as never) }).toEqual({ left: 114, top: 509, width: 96, height: 134 });
  vi.unstubAllGlobals();
});
