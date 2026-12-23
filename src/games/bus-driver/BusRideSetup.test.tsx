import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../state/AppState';
import BusRide from './BusRide';

const driver = { id: 'p0', name: 'Lena', avatar: '🙂', color: '#ffd23f' };
const setup = () =>
  renderToStaticMarkup(
    <AppProvider>
      <BusRide driver={driver as never} onPlayAgain={() => {}} onExit={() => {}} />
    </AppProvider>,
  );

describe('the bus ride setup', () => {
  it('keeps the driver, the bus and who drives in one head that stays put', () => {
    const out = setup();
    const head = out.slice(out.indexOf('class="ride-head"'), out.indexOf('Which road?'));
    expect(head).toContain('driver-bus');
    expect(head).toContain('Lena drives the bus');
  });

  it('has the daily challenge as its last choice', () => {
    const out = setup();
    expect(out.indexOf('Daily challenge')).toBeGreaterThan(out.indexOf('Your rides'));
    expect(out.indexOf('Daily challenge')).toBeLessThan(out.indexOf('Start the ride'));
  });

  it('keeps Classic free and the other roads and lengths Premium', () => {
    const out = setup();
    for (const locked of ['Diamond', '1-2-1-2-1', 'Short', 'Long']) expect(out).toMatch(new RegExp(`aria-label="${locked}\\. Premium feature, locked`));
    expect(out).not.toMatch(/aria-label="Classic\. Premium feature/);
  });
});
