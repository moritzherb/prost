import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const room = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => room.value }));

const { default: Room } = await import('./Room');
const at = (state: Record<string, unknown>, joinCode: string | null = null) => {
  room.value = { status: 'idle', role: null, code: null, members: [], message: null, ...state };
  return renderToStaticMarkup(<Room joinCode={joinCode} />);
};

describe('room start', () => {
  it('keeps the code typed when the join failed, to fix or try again', () => {
    const out = at({ status: 'error', role: 'guest', code: 'KX7Q', message: 'No room with code KX7Q.' });
    expect(out).toContain('No room with code KX7Q.');
    expect(out).toMatch(/id="room-code"[^>]*value="KX7Q"|value="KX7Q"[^>]*id="room-code"/);
  });

  it('starts empty otherwise', () => {
    expect(at({})).not.toContain('value="KX7Q"');
    expect(at({ status: 'error', role: 'host', code: 'KX7Q' })).not.toContain('value="KX7Q"');
  });

  it('a link offers its room; one that was cut off, the code to type', () => {
    expect(at({}, 'KX7Q.ABCDEFGH23456789')).not.toContain('id="room-code"');
    expect(at({}, 'KX7Q.ABCDEFGH23456789')).toContain('KX7Q');
    expect(at({}, 'KX')).toMatch(/id="room-code"[^>]*value="KX"|value="KX"[^>]*id="room-code"/);
  });
});
