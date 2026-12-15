import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import Stepper from '../../components/Stepper';
import { getLang, t } from '../../i18n';
import { celebrate, sfx } from '../../lib/fx';
import { usePersistentState } from '../../lib/storage';
import Sheet from '../../components/Sheet';
import { useCrewButton } from '../../lib/turn';
import { useShared } from '../../net/shared';
import { canSeal } from '../../net/table';
import { OldApps } from '../../premium/RulesBits';
import type { GameProps } from '../types';
import GeoMap, { type Pin } from './GeoMap';
import { addPlayers, allGuessed, CATEGORIES, cleanGeo, DEFAULT_ROUNDS, end, geoFor, guess, MAX_ROUNDS, MIN_ROUNDS, newGeo, next, reveal, standings, rebaseGuess, validGuestGuess, type Category, type Contestant, type CountriesData, type Geo, type PlacesData, type Point, type Text, type WorldData } from './logic';
import { useApp } from '../../state/AppState';

type Act = (fn: (g: Geo) => Geo) => void;
interface Data {
  world: WorldData;
  countries: CountriesData;
  places: PlacesData;
}
const tr = (x: Text) => x[getLang()] ?? x.en;

/** The maps are loaded only when the game opens (about 75 kB compressed). */
let cache: Data | null = null;
function useData(): Data | null {
  const [data, setData] = useState(cache);
  useEffect(() => {
    if (cache) return;
    let live = true;
    void Promise.all([import('./data/world.json'), import('./data/countries.json'), import('./data/places.json')]).then(([w, c, p]) => {
      cache = { world: w.default as WorldData, countries: c.default as unknown as CountriesData, places: p.default as unknown as PlacesData };
      if (live) setData(cache);
    });
    return () => {
      live = false;
    };
  }, []);
  return data;
}

/** What to find: a country, a capital, a big city, or a city of one country (picked from the list). */
type Kind = Category | 'country';
interface Setup {
  kind: Kind;
  /** The country map, for the cities of one country. */
  country: string;
  rounds: number;
}
const KINDS: Kind[] = [...CATEGORIES, 'country'];
const cleanSetup = (raw: unknown): Setup => {
  const s = raw as (Partial<Setup> & { mode?: string }) | null;
  const rounds = typeof s?.rounds === 'number' && s.rounds >= MIN_ROUNDS && s.rounds <= MAX_ROUNDS ? s.rounds : DEFAULT_ROUNDS;
  const country = typeof s?.country === 'string' && s.country ? s.country : typeof s?.mode === 'string' && !(CATEGORIES as readonly string[]).includes(s.mode) ? s.mode : 'DE';
  const kind: Kind = KINDS.includes(s?.kind as Kind) ? (s!.kind as Kind) : typeof s?.mode === 'string' ? ((CATEGORIES as readonly string[]).includes(s.mode) ? (s.mode as Kind) : 'country') : 'world';
  return { kind, country, rounds };
};
/** The mode a game is started in. */
const modeOf = (s: Setup, countries: CountriesData) => (s.kind === 'country' ? (s.country in countries.c ? s.country : Object.keys(countries.c)[0]) : s.kind);

/* ---------------- One phone: everyone pins in turn, passing the phone ---------------- */

export default function GeoBee({ players, exit }: GameProps) {
  const data = useData();
  const [g, setG] = usePersistentState<Geo | null>('geo-bee:game', null, cleanGeo);
  const [setup, setSetup] = usePersistentState<Setup>('geo-bee:setup', cleanSetup(null), cleanSetup);
  useCrewButton('crew');
  const crew: Contestant[] = players.map((p) => ({ id: p.id, name: p.name, color: p.color }));
  const key = crew.map((p) => p.id).join();
  useEffect(() => {
    setG((cur) => (cur ? addPlayers(cur, crew) : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const act: Act = (fn) => setG((cur) => (cur ? fn(cur) : cur));
  // Everyone has pinned: the round ends by itself.
  useEffect(() => {
    if (data && g?.phase === 'guess' && allGuessed(g)) act((x) => reveal(x, data.world, data.countries));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, g]);

  if (!data) return <Loading />;
  if (!g) return <SetupScreen data={data} setup={setup} onChange={setSetup} onStart={() => setG(newGeo(modeOf(setup, data.countries), crew, setup.rounds, data.world, data.countries, undefined, data.places))} />;
  if (g.phase === 'over') return <End g={g} again={() => setG(newGeo(g.mode, g.players, Math.max(MIN_ROUNDS, g.rounds.length), data.world, data.countries, undefined, data.places))} exit={exit} />;
  if (g.phase === 'reveal') return <Reveal g={g} data={data} onNext={() => act(next)} onEnd={() => act(end)} />;
  const turn = g.players.find((p) => !(p.id in g.guesses));
  if (!turn) return <Loading />;
  return <PassAndGuess key={`${g.at}:${turn.id}`} g={g} data={data} who={turn} onGuess={(p) => act((x) => guess(x, turn.id, p))} />;
}

/** "Pass the phone to Lena", then her map: nobody else's pins show. */
function PassAndGuess({ g, data, who, onGuess }: { g: Geo; data: Data; who: Contestant; onGuess: (p: Point) => void }) {
  const [ready, setReady] = useState(false);
  if (!ready)
    return (
      <div className="bd">
        <div className="bd-head center">
          <span className="kicker">{t('Round {n} of {m}', { n: g.at + 1, m: g.rounds.length })}</span>
          <h2 className="bd-title big" style={{ color: who.color }}>
            {who.name}
          </h2>
          <p className="lead">{t('Pass the phone to {name}. Everyone else: look away.', { name: who.name })}</p>
        </div>
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => setReady(true)}>
            {t('I’m {name}: show the map', { name: who.name })}
          </BigButton>
        </div>
      </div>
    );
  return <Guess g={g} data={data} me={who} onGuess={onGuess} />;
}

/* ---------------- Rooms: everyone pins on their own phone ---------------- */

interface Shared {
  g: Geo | null;
}
const guestMove = (cur: Shared, nx: Shared, from: string) => !!cur.g && !!nx.g && validGuestGuess(cur.g, nx.g, from);
// Two pins at the same moment: the later one is put on the state the first made, not lost.
const rebase = (cur: Shared, base: Shared, nx: Shared, from: string): Shared | null => {
  const g = cur.g && base.g && nx.g ? rebaseGuess(cur.g, base.g, nx.g, from) : null;
  return g ? { ...cur, g } : null;
};

/** What phone `id` is sent: nobody else's pin and no place before the reveal. */
const forPhone = (s: Shared, id: string): Shared => (s.g ? { g: geoFor(s.g, id) } : s);

export function GeoBeeOnline() {
  const data = useData();
  const { state, set, room, isHost, myId } = useShared<Shared>('gb', { g: null }, undefined, undefined, guestMove, rebase, forPhone);
  const [setup, setSetup] = usePersistentState<Setup>('geo-bee:setup', cleanSetup(null), cleanSetup);
  useCrewButton(!state.g && isHost ? 'room' : null);
  // Only phones with sealed messages: an old app's gets nothing of this game, so it doesn't play.
  const crew: Contestant[] = room.members.filter(canSeal).map((m) => ({ id: m.id, name: m.name, color: m.color }));
  const key = crew.map((p) => p.id).join();
  const g = state.g ? cleanGeo(state.g) : null;
  const act: Act = (fn) => set((s) => (s.g ? { g: fn(s.g) } : s));
  useEffect(() => {
    if (isHost && g) act((x) => addPlayers(x, crew));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, key, !!g]);
  // The host ends the round once every player still online has pinned: one who left or dropped out
  // doesn't hold the others up.
  const online = new Set(room.members.filter((m) => m.online).map((m) => m.id));
  const here = (id: string) => online.has(id);
  const onlineKey = [...online].join();
  useEffect(() => {
    if (isHost && data && g?.phase === 'guess' && allGuessed(g, here)) act((x) => reveal(x, data.world, data.countries));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, data, g, onlineKey]);

  if (!data) return <Loading />;
  if (!g) {
    if (isHost) return <SetupScreen data={data} setup={setup} onChange={setSetup} notice={<OldApps members={room.members} />} onStart={() => set({ g: newGeo(modeOf(setup, data.countries), crew, setup.rounds, data.world, data.countries, undefined, data.places) })} />;
    const host = room.members.find((m) => m.host)?.name;
    return (
      <div className="bd">
        <div className="connecting">
          <h2 className="bd-title">{t('Geography Bee')}</h2>
          <p className="lead">{host ? t('Waiting for {name} to start…', { name: host }) : t('Waiting for the host to start…')}</p>
        </div>
      </div>
    );
  }
  if (g.phase === 'over') return <End g={g} again={isHost ? () => set({ g: newGeo(g.mode, g.players, Math.max(MIN_ROUNDS, g.rounds.length), data.world, data.countries, undefined, data.places) }) : undefined} />;
  if (g.phase === 'reveal') return <Reveal g={g} data={data} onNext={isHost ? () => act(next) : undefined} onEnd={isHost ? () => act(end) : undefined} me={myId} />;
  const me = g.players.find((p) => p.id === myId);
  return (
    <Guess
      key={g.at}
      g={g}
      data={data}
      me={me}
      onGuess={(p) => act((x) => guess(x, myId, p))}
      waiting={g.players.filter((p) => here(p.id)).length}
    />
  );
}

/* ---------------- Screens ---------------- */

function Loading() {
  return (
    <div className="bd">
      <div className="connecting">
        <p className="lead">{t('Loading the map…')}</p>
      </div>
    </div>
  );
}

const flag = (cc: string) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');
const KIND_INFO: Record<Kind, { icon: string; name: () => string }> = {
  world: { icon: '🌍', name: () => t('Countries') },
  capitals: { icon: '🏛️', name: () => t('Capitals') },
  cities: { icon: '🏙️', name: () => t('Big cities') },
  country: { icon: '📍', name: () => t('Cities of a country') },
};

function SetupScreen({ data, setup, onChange, onStart, notice }: { data: Data; setup: Setup; onChange: (s: Setup) => void; onStart: () => void; notice?: ReactNode }) {
  const known = useApp().knows('geo-bee');
  const [listOpen, setListOpen] = useState(false);
  const list = Object.entries(data.countries.c)
    .map(([id, c]) => ({ id, name: tr(c) }))
    .sort((a, b) => a.name.localeCompare(b.name, getLang()));
  const chosen = list.find((c) => c.id === setup.country) ?? list[0];
  return (
    <div className="bd gb-setup">
      <div className="gb-setup-mid">
        <div className="bd-head center">
          <h2 className="bd-title">{t('Geography Bee')}</h2>
          {!known && <p className="lead">{t('A place is named. Everyone puts a pin where they think it is. Closest wins.')}</p>}
        </div>
        <div className="gb-kinds" role="radiogroup" aria-label={t('What to find')}>
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={setup.kind === k}
              className={setup.kind === k ? 'on' : ''}
              onClick={() => {
                onChange({ ...setup, kind: k });
                if (k === 'country') setListOpen(true);
              }}
            >
              <span className="gb-kind-icon" aria-hidden="true">
                {KIND_INFO[k].icon}
              </span>
              {KIND_INFO[k].name()}
            </button>
          ))}
        </div>
        <div className="gb-pick">
          {setup.kind === 'country' ? (
            <button type="button" className="gb-chosen" onClick={() => setListOpen(true)} aria-haspopup="dialog">
              <span aria-hidden="true">{flag(chosen.id)}</span>
              <span className="gb-chosen-name">{chosen.name}</span>
              <span className="gb-chosen-change">{t('Change')}</span>
            </button>
          ) : known ? null : (
            <p className="lead center gb-kind-hint">
              {setup.kind === 'world' ? t('Find the named country on the world map.') : setup.kind === 'capitals' ? t('Find the capital of the named country.') : t('Find one of the biggest cities in the world.')}
            </p>
          )}
        </div>
        <Stepper label={t('Rounds')} value={setup.rounds} min={MIN_ROUNDS} max={MAX_ROUNDS} name={String} onChange={(rounds) => onChange({ ...setup, rounds })} />
        <p className="fine-print center">{t('Maps made with Natural Earth (public domain).')}</p>
      </div>
      <Sheet open={listOpen} onClose={() => setListOpen(false)} title={t('Pick a country')} closeLabel={t('Close')}>
        <div className="gb-countries" role="radiogroup" aria-label={t('Country')}>
          {list.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={setup.country === c.id}
              className={setup.country === c.id ? 'on' : ''}
              onClick={() => {
                onChange({ ...setup, country: c.id });
                setListOpen(false);
              }}
            >
              <span aria-hidden="true">{flag(c.id)}</span>
              {c.name}
            </button>
          ))}
        </div>
      </Sheet>
      {notice}
      <div className="sticky-action">
        <BigButton size="xl" onClick={onStart}>
          {t('Start')}
        </BigButton>
      </div>
    </div>
  );
}

function Prompt({ g }: { g: Geo }) {
  return (
    <div className="gb-prompt center">
      <span className="kicker">{t('Round {n} of {m}', { n: g.at + 1, m: g.rounds.length })}</span>
      <h2 className="bd-title">{g.rounds[g.at].of ? t('Where is the capital of {country}?', { country: tr(g.rounds[g.at].of!) }) : t('Where is {place}?', { place: tr(g.rounds[g.at].name) })}</h2>
    </div>
  );
}

function Guess({ g, data, me, onGuess, waiting }: { g: Geo; data: Data; me?: Contestant; onGuess: (p: Point) => void; waiting?: number }) {
  const [pin, setPin] = useState<Point | null>(null);
  const done = me ? g.guesses[me.id] : undefined;
  const shown = done ?? pin;
  const count = Object.keys(g.guesses).length;
  return (
    <div className="bd gb">
      <Prompt g={g} />
      <GeoMap
        mode={g.mode}
        world={data.world}
        countries={data.countries}
        pins={shown && me ? [{ ...shown, color: me.color }] : []}
        onPlace={me && !done ? (p) => (setPin(p), sfx.tick()) : undefined}
        label={t('Map: tap to put your pin, drag to move around, pinch to zoom')}
      />
      <div className="sticky-action stack">
        {!me ? (
          <p className="lead center">{t('You’re watching this round.')}</p>
        ) : done ? (
          <p className="lead center">{t('Pin set. Waiting for the others ({n} of {m})…', { n: count, m: waiting ?? g.players.length })}</p>
        ) : (
          <BigButton size="xl" disabled={!pin} onClick={() => pin && onGuess(pin)}>
            {pin ? t('Lock in my pin') : t('Tap the map to put your pin')}
          </BigButton>
        )}
      </div>
    </div>
  );
}

const km = (n: number) => (n === 0 ? t('Spot on') : t('{n} km', { n: new Intl.NumberFormat(getLang()).format(n < 10 ? Math.round(n * 10) / 10 : Math.round(n)) }));

function Reveal({ g, data, onNext, onEnd, me }: { g: Geo; data: Data; onNext?: () => void; onEnd?: () => void; me?: string }) {
  const target = g.rounds[g.at];
  const res = g.results[g.at] ?? {};
  const rows = g.players.filter((p) => res[p.id]).sort((a, b) => res[b.id].pts - res[a.id].pts);
  const pins: Pin[] = rows.map((p) => ({ lat: res[p.id].lat, lon: res[p.id].lon, color: p.color, label: p.name }));
  let goal: Point | null = target.city ?? null;
  if (!goal) {
    // A star in the middle of the country's biggest part, so a small one is easy to spot.
    const c = data.world.c.find((x) => x.id === target.country);
    const ring = c?.r.reduce((a, b) => (b.length > a.length ? b : a), [] as number[]) ?? [];
    if (ring.length) {
      let lon = 0;
      let lat = 0;
      for (let i = 0; i < ring.length; i += 2) (lon += ring[i]), (lat += ring[i + 1]);
      const n = ring.length / 2;
      goal = { lat: lat / n / data.world.k, lon: lon / n / data.world.k };
    }
  }
  if (goal) pins.push({ ...goal, color: '#fff', goal: true });
  // A line from every pin to the place (to the star for a country).
  const lines = goal ? rows.map((p) => [res[p.id], goal, p.color] as [Point, Point, string]) : undefined;
  useEffect(() => {
    if (me && res[me]?.pts > 4000) sfx.tada();
    else sfx.pop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per round
  }, [g.at]);
  const last = g.at + 1 >= g.rounds.length;
  return (
    <div className="bd gb gb-reveal">
      <div className="gb-prompt center">
        <span className="kicker">{t('Round {n} of {m}', { n: g.at + 1, m: g.rounds.length })}</span>
        <h2 className="bd-title">{tr(target.name)}</h2>
      </div>
      <GeoMap mode={g.mode} world={data.world} countries={data.countries} pins={pins} highlight={target.country} lines={lines} label={t('Map with everyone’s pins and the place')} />
      <ol className="vr-results gb-round">
        {rows.map((p) => (
          <li key={p.id} className={p.id === me ? 'won' : ''}>
            <span className="pq-dot" style={{ background: p.color }} />
            <span className="vr-results-name">{p.name}</span>
            <span className="gb-km">{km(res[p.id].km)}</span>
            <span className="vr-results-n">{res[p.id].pts}</span>
          </li>
        ))}
        {!rows.length && <li className="gb-none">{t('No pins this round.')}</li>}
      </ol>
      <div className="sticky-action stack">
        {onNext ? (
          <BigButton size="xl" onClick={onNext}>
            {last ? t('See the final results') : t('Next round')}
          </BigButton>
        ) : (
          <p className="lead center">{t('Waiting for the host…')}</p>
        )}
        {onEnd && !last && (
          <BigButton variant="glass" onClick={onEnd}>
            {t('End the game')}
          </BigButton>
        )}
      </div>
    </div>
  );
}

function End({ g, again, exit }: { g: Geo; again?: () => void; exit?: () => void }) {
  const rows = standings(g);
  const winners = rows.filter((r) => r.place === 1 && r.total > 0);
  useEffect(() => {
    if (winners.length) celebrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="bd gb-end">
      <Finished game="geo-bee" end />
      <div className="bd-head center">
        <span className="kicker">{t('{n} rounds', { n: g.results.length })}</span>
        <h2 className="bd-title big">{winners.length ? t('{name} wins', { name: winners.map((w) => w.name).join(' & ') }) : t('Game over')}</h2>
      </div>
      <ol className="vr-results gb-final">
        {rows.map((r) => (
          <li key={r.id} className={r.place === 1 && r.total > 0 ? 'won' : ''} style={{ '--chip': r.color } as CSSProperties}>
            <span className="pq-dot" style={{ background: r.color }} />
            <span className="vr-results-name">
              {r.name}
              <small className="gb-stats">
                {r.avgKm == null ? t('No pins') : t('Average {km} · best {best}', { km: km(r.avgKm), best: km(r.best!.km) })}
              </small>
            </span>
            <span className="vr-results-n">{r.total}</span>
          </li>
        ))}
      </ol>
      <EndActions again={again} exit={exit} />
    </div>
  );
}
