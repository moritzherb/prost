import { useCallback, useState } from 'react';
import BigButton from '../../components/BigButton';
import Tap from '../../components/Tap';
import { t, tx } from '../../i18n';
import { useApp, type Player } from '../../state/AppState';
import Boarding from './Boarding';
import BoardRide from './BoardRide';
import { BOARD_ROWS } from './board';
import { unlocked, type FeatureId } from '../../premium/catalog';
import PresetShelf from '../../premium/PresetShelf';
import { Locked } from '../../premium/PremiumLock';
import { useEntitlements } from '../../premium/store';
import { allowedRide, boardLayout, classicQuestions, cleanRide, type CustomRide, type RideLength, type Road } from './premium';
import RideEditor from './RideEditor';
import ClassicRide from './ClassicRide';
import RideFinish, { type RideStats } from './RideFinish';
import Avatar from '../../components/Avatar';
import Glyph from '../../components/Glyph';
import { dayKey } from '../../premium/solo';
import { recordDaily } from './daily';
import type { RideProgress, RideRun } from './online-logic';
import type { RideSetup } from './premium';

type RideMode = Road;

const LENGTH_INFO: Record<RideLength, { name: string; text: string }> = {
  short: { name: tx('Short'), text: tx('A shorter ride: three questions, or three rows of cards.') },
  classic: { name: tx('Classic'), text: tx('The ride as it always was.') },
  long: { name: tx('Long'), text: tx('A longer ride: eight questions, or seven rows. A miss never costs more than 5 sips.') },
};

const RIDE_SPEC = { game: 'bus-driver', kind: 'ride', data: cleanRide };

const MODES: { id: RideMode; name: string; layout: number[]; explain: string }[] = [
  {
    id: 'classic',
    name: tx('Classic'),
    layout: [5],
    explain:
      tx('Fresh deck, all five questions from part 1 in a row. Get one wrong: drink the question number in sips and start again from question 1.'),
  },
  {
    id: 'diamond',
    name: tx('Diamond'),
    layout: BOARD_ROWS.diamond,
    explain:
      tx(
        'A 1-2-3-2-1 diamond. Bottom card: red or black? Then higher or lower, row by row, following the road: you can only pick a card that touches the one below. Wrong: drink the row number, the turned cards get covered, start again at the bottom.',
      ),
  },
  {
    id: 'zigzag',
    name: '1-2-1-2-1',
    layout: BOARD_ROWS.zigzag,
    explain:
      tx('Single cards: red or black? Pairs: pick a card, higher or lower? Wrong: drink the row number, the turned cards get covered, start again at the bottom.'),
  },
];

/** The road's name, already translated. */
export const roadName = (road: Road) => t(MODES.find((m) => m.id === road)!.name);

/** The ride itself on the road picked: one phone, or the driver's own in a room. */
export function RideRoad({ driver, drive, day, onFinish, onProgress, resume }: {
  driver: Player;
  drive: RideSetup;
  day: string | null;
  onFinish: (stats: RideStats) => void;
  onProgress?: (p: RideProgress, run: RideRun) => void;
  /** On several phones: the ride the room kept, to carry on after a reload. */
  resume?: RideRun | null;
}) {
  return drive.road === 'classic' ? (
    <ClassicRide
      driver={driver}
      onFinish={onFinish}
      ids={drive.ride?.questions ?? classicQuestions(drive.length)}
      onWrong={drive.ride?.onWrong}
      daily={day ?? undefined}
      onProgress={onProgress}
      resume={resume?.kind === 'classic' ? resume : undefined}
    />
  ) : (
    <BoardRide
      key={drive.road}
      driver={driver}
      mode={drive.road}
      length={drive.length}
      rowQuestions={drive.ride?.rows}
      onFinish={onFinish}
      onProgress={onProgress}
      resume={resume?.kind === 'board' ? resume.s : undefined}
    />
  );
}

interface Props {
  driver: Player;
  /** Start part 1 again with everyone. */
  onPlayAgain: () => void;
  onExit: () => void;
  /** On several phones: the host picks the road here and the driver drives on their own phone. */
  online?: { start: (drive: RideSetup, day: string | null) => void };
}

/** Part 3: pick how the bus is driven, drive it, arrive. */
export default function BusRide({ driver, onPlayAgain, onExit, online }: Props) {
  const known = useApp().knows('bus-driver');
  const [mode, setMode] = useState<RideMode>('classic');
  const [length, setLength] = useState<RideLength>('classic');
  const [custom, setCustom] = useState<{ id: string; ride: CustomRide } | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; name: string; ride: CustomRide } | null>(null);
  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);
  // The daily challenge (free for everyone): the classic ride on today's cards.
  const [daily, setDaily] = useState(false);
  // What will be driven: Premium choices only with Premium (checked again here, not only in the buttons).
  const choice = daily ? allowedRide({ road: 'classic', length: 'classic' }, may) : allowedRide({ road: mode, length, ride: custom?.ride }, may);
  // The day is fixed when the bus sets off (a ride past midnight keeps its deck).
  const [day, setDay] = useState<string | null>(null);
  const [dailyResult, setDailyResult] = useState<{ best: number; isBest: boolean } | null>(null);
  // Fixed when the bus sets off: Premium ending mid-ride never changes or ends the ride.
  const [driving, setDriving] = useState<typeof choice | null>(null);
  const drive = driving ?? choice;
  const [started, setStarted] = useState(false);
  // "Start the ride": the bus pulls up and takes the driver away first. The ride starts under the
  // bus while it fades out, so the road picker never shows through again.
  const [boarding, setBoarding] = useState(false);
  const ride = useCallback(() => setStarted(true), []);
  const boarded = useCallback(() => setBoarding(false), []);
  const [stats, setStats] = useState<RideStats | null>(null);

  if (stats) return <RideFinish driver={driver} stats={stats} daily={dailyResult} onPlayAgain={onPlayAgain} onExit={onExit} />;

  const current = MODES.find((m) => m.id === drive.road)!;
  // In the same place either way, so the bus doesn't start over when the ride appears under it.
  const bus = boarding && <Boarding driver={driver} road={t(current.name)} onRide={ride} onDone={boarded} />;
  if (started) {
    return (
      <>
        <RideRoad
          driver={driver}
          drive={drive}
          day={day}
          onFinish={(s) => {
            if (day) setDailyResult(recordDaily(s.drawn, day));
            setStats(s);
          }}
        />
        {bus}
      </>
    );
  }

  return (
    <>
      <div className="bd">
        {/* The driver, the bus and who drives stay put; only the choices under them scroll. */}
        <div className="ride-head">
        <div className="driver-hero pop-in">
          <span className="driver-bus">
            <Glyph name="bus" />
          </span>
          <span className="bd-avatar xl" style={{ background: driver.color }}>
            <Avatar name={driver.name} color={driver.color} photo={driver.photo} />
          </span>
        </div>
        <div className="bd-head center">
          <span className="kicker">{t('Part 3: The bus ride')}</span>
          <h2 className="bd-title big">{t('{name} drives the bus', { name: driver.name })}</h2>
        </div>
        </div>

        <div className="ride-choices">
        {!daily && (
        <>
        <section className="section no-fold">
          <h3 className="section-title">{t('Which road?')}</h3>
          <div className="seg three">
            {MODES.map((m) => {
              const rows = m.id === 'classic' ? [classicQuestions(drive.length).length] : boardLayout(m.id, drive.length).rows;
              const inner = (
                <>
                  <MiniLayout rows={rows} />
                  <span className="seg-main">{t(m.name)}</span>
                </>
              );
              return m.id !== 'classic' && !may('bus-driver.roads') ? (
                <Locked key={m.id} feature="bus-driver.roads" locked className="seg-btn size-btn" label={t(m.name)}>
                  {inner}
                </Locked>
              ) : (
                <Tap key={m.id} className={`seg-btn size-btn${m.id === drive.road ? ' active' : ''}`} onClick={() => (setCustom(null), setMode(m.id))} ariaLabel={t(m.name)}>
                  {inner}
                </Tap>
              );
            })}
          </div>
          {!known && <p className="lead">{t(current.explain)}</p>}
        </section>

        <section className="section no-fold">
          <h3 className="section-title">{t('How long?')}</h3>
          <div className="seg three" role="radiogroup" aria-label={t('How long?')}>
            {(['classic', 'short', 'long'] as const).map((l) =>
              l !== 'classic' && !may('bus-driver.length') ? (
                <Locked key={l} feature="bus-driver.length" locked radio className="seg-btn" label={t(LENGTH_INFO[l].name)}>
                  <span className="seg-main">{t(LENGTH_INFO[l].name)}</span>
                </Locked>
              ) : (
                <button key={l} type="button" role="radio" aria-checked={drive.length === l} className={`seg-btn${drive.length === l ? ' active' : ''}`} onClick={() => (setCustom(null), setLength(l))}>
                  <span className="seg-main">{t(LENGTH_INFO[l].name)}</span>
                </button>
              ),
            )}
          </div>
          {!known && <p className="lead">{t(LENGTH_INFO[drive.length].text)}</p>}
        </section>

        </>
        )}

        {!daily && (
        <>
        <section className="section">
          <h3 className="section-title">{t('Your rides')}</h3>
          <PresetShelf
            feature="bus-driver.custom-ride"
            spec={RIDE_SPEC}
            picked={custom?.id}
            title={t('Custom rides')}
            onPick={(p) => setCustom(custom?.id === p.id ? null : { id: p.id, ride: p.data })}
            onEdit={(p) => setEditing(p ? { id: p.id, name: p.name, ride: p.data } : { id: null, name: '', ride: { road: drive.road, length: drive.length, onWrong: 'start' } })}
          />
        </section>
        </>
        )}

        {/* The daily challenge is the last choice (the spec). */}
        <div className="settings-list">
          <Tap className={`setting-row${daily ? ' on' : ''}`} onClick={() => setDaily(!daily)} ariaLabel={t('Daily challenge')}>
            <span className="setting-emoji" aria-hidden="true">
              <Glyph name="calendar" />
            </span>
            <span className="setting-text">
              <span className="setting-label">{t('Daily challenge')}</span>
              <span className="setting-hint">{t('Today’s cards, the same for everyone who drives the bus today. The classic ride: the fewer cards, the better.')}</span>
            </span>
            <span className="switch">
              <span className="switch-knob" />
            </span>
          </Tap>
        </div>
        </div>

        <div className="sticky-action">
          <BigButton size="xl" onClick={() => {
            if (online) return online.start(choice, daily ? dayKey() : null);
            setDriving(choice);
            setDay(daily ? dayKey() : null);
            setBoarding(true);
          }}>
            {t('Start the ride')}
          </BigButton>
        </div>
      </div>
      {bus}
      {editing && (
        <RideEditor
          initial={editing}
          onDone={(saved) => {
            setEditing(null);
            if (saved) setCustom(saved);
          }}
        />
      )}
    </>
  );
}

/** Tiny card backs showing how the cards are laid out (top row first). */
function MiniLayout({ rows }: { rows: number[] }) {
  return (
    <span className="mini-pyramid" aria-hidden>
      {[...rows].reverse().map((n, r) => (
        <span key={r} className="mini-pyramid-row">
          {Array.from({ length: n }, (_, k) => (
            <i key={k} />
          ))}
        </span>
      ))}
    </span>
  );
}
