import { pick } from '../lib/random';
import { load, save, usePersistentState } from '../lib/storage';
import { AVATARS, PLAYER_COLORS } from '../state/AppState';
import type { Profile } from './protocol';

const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * This phone's id in rooms, kept on this phone only. The profile's own id comes along with an account
 * or a backup, and a room keeps out a second phone with the id of one that is in it: from then on a
 * phone has one of its own.
 */
export function roomId(profileId: string): string {
  const saved = load<unknown>('room-id', null);
  if (typeof saved === 'string' && saved) return saved;
  const copied = load<unknown>('account-sync', null) !== null || load<unknown>('sync-restored', null) !== null;
  const id = copied ? newId() : profileId;
  save('room-id', id);
  return id;
}

function newProfile(): Profile {
  return {
    clientId: newId(),
    name: '',
    avatar: pick(AVATARS),
    color: pick(PLAYER_COLORS),
  };
}

/** Who this phone is when it joins a room. Saved, so the name is there next time. */
export function useProfile() {
  const [profile, setProfile] = usePersistentState<Profile>('me', newProfile());
  return {
    profile,
    setName: (name: string) => setProfile((p) => ({ ...p, name: name.slice(0, 18) })),
    /** Another colour behind the letter. */
    rerollColor: () => setProfile((p) => ({ ...p, color: pick(PLAYER_COLORS.filter((c) => c !== p.color)) })),
    setColor: (color: string) => setProfile((p) => ({ ...p, color })),
    setPhoto: (photo: string | undefined) => setProfile((p) => ({ ...p, photo })),
  };
}
