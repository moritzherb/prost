import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WhoStarts from './WhoStarts';

const players = [
  { id: 'a', name: 'Lena', color: '#ffd23f' },
  { id: 'b', name: 'Tom', color: '#6cb6ff' },
];

describe('Who starts', () => {
  it('marks the one who starts and offers a random pick', () => {
    const html = renderToStaticMarkup(<WhoStarts players={players} starterId="b" onPick={() => {}} lead="Then the cup goes round." />);
    expect(html).toContain('Who starts?');
    expect(html).toContain('Then the cup goes round.');
    expect(html.match(/pick-chip selected/g)).toHaveLength(1);
    expect(html).toContain('Random pick');
  });

  it('in teams shows each chip’s team instead, and what the game puts under them', () => {
    const html = renderToStaticMarkup(
      <WhoStarts players={players} starterId="a" onPick={() => {}} team={(_, i) => ({ color: '#111', label: `Team ${i + 1}`, onTap: () => {} })} below={<b>Starts: Lena</b>} />,
    );
    expect(html).not.toContain('selected');
    expect(html.match(/pick-chip teamed/g)).toHaveLength(2);
    expect(html).toContain('Team 2');
    expect(html).toContain('Starts: Lena');
    expect(html).not.toContain('Random pick');
  });
});
