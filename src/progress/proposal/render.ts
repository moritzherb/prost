import { PROPOSED_ACHIEVEMENTS, achievementXp } from './achievementsProposal';
import { GAME_PROFILES, MIX, MODELS, PLAYERS, expectedGameXp, farmer, gameXp, levelTable, model, seasonTotal, simulate, type Model, type Rarity } from './economy';

/*
 * PROPOSAL ONLY: writes the computed tables of docs/SEASON_ECONOMY_PROPOSAL.md (between its
 * "generated" markers). proposal.test.ts checks the document still matches; to rewrite it run
 * `UPDATE_PROPOSAL=1 npx vitest run src/progress/proposal`.
 */

const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)} %`;
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

const count = (track: Record<number, Rarity>, r: Rarity) => Object.values(track).filter((x) => x === r).length;
const levelsOf = (track: Record<number, Rarity>, r: Rarity) =>
  Object.entries(track)
    .filter(([, x]) => x === r)
    .map(([l]) => l)
    .join(', ');

function examples(m: Model) {
  const p = (id: string) => GAME_PROFILES.find((g) => g.id === id)!;
  const rows: [string, string, ReturnType<typeof gameXp>][] = [
    ['Short: Speed, room, 4 min, won against 3 verified players', 'speed', gameXp(m, p('speed'), { minutes: 4, completed: true, won: true, verifiedOthers: 3 })],
    ['Short: Speed, rushed (1 min)', 'speed', gameXp(m, p('speed'), { minutes: 1, completed: true })],
    ['Medium: Mäxchen, one phone, 15 min', 'maexchen', gameXp(m, p('maexchen'), { minutes: 15, completed: true })],
    ['Medium: Mäxchen, one phone, 7 min (cut short but finished)', 'maexchen', gameXp(m, p('maexchen'), { minutes: 7, completed: true })],
    ['Long: Spellbound, room, 45 min, lost', 'spellbound', gameXp(m, p('spellbound'), { minutes: 45, completed: true, won: false, verifiedOthers: 3 })],
    ['Long: Spellbound, room, 45 min, won', 'spellbound', gameXp(m, p('spellbound'), { minutes: 45, completed: true, won: true, verifiedOthers: 3 })],
    ['Long: Spellbound, left after 30 min', 'spellbound', gameXp(m, p('spellbound'), { minutes: 30, completed: false })],
    ['Medium: 7th Trash of the same game day', 'trash', gameXp(m, p('trash'), { minutes: 15, completed: true, nthToday: 7 })],
  ];
  return table(
    ['Game', 'Base', 'Time factor', 'Bonus', 'Other factor', 'XP'],
    rows.map(([label, , x]) => [label, x.base, x.time.toFixed(2), x.bonus ? `+${pct(x.bonus)}` : '–', x.factor === 1 || x.factor === 0 ? '–' : `× ${x.factor}`, `**${x.xp}**`]),
  );
}

function modelSection(m: Model) {
  const levels = levelTable(m);
  const farm = farmer(m);
  const sims = PLAYERS.map((p) => [simulate(m, p, null), simulate(m, p, achievementXp(m))] as const);
  const out = [
    `### Model ${m.id}: ${m.name}`,
    '',
    table(
      ['Setting', 'Value'],
      [
        ['Levels', m.levels],
        ['XP to the next level', `${m.curve.first} + ${m.curve.step} × (level − 1): ${levels[0].need} for level 1 … ${levels.at(-1)!.need} for level ${m.levels}`],
        ['Total XP for the season', `**${n(seasonTotal(m))}**`],
        ['Full XP of a game', `short ${m.base.short} · medium ${m.base.medium} · long ${m.base.long} · open-ended ${m.base.session}`],
        ['Completion', 'only a normal end at the game\'s minimum length or more earns XP (time factor below)'],
        ['Win bonus', `+${pct(m.winBonus)} for a verified room win against at least 2 verified players; +${pct(m.solvedBonus)} for a solved solitaire`],
        ['Catch-up', m.catchUp ? `the week's first ${m.catchUp.games} games × ${m.catchUp.factor}` : 'none'],
        ['Repeats', `from the ${m.repeat.from}th finish of the same game on one game day: × ${m.repeat.factor}`],
        ['Daily cap (games)', `${n(m.dailyCap)} XP per game day (≈ ${Math.round(m.dailyCap / expectedGameXp(m))} normal games)`],
        ['Achievement XP', `common ${m.achievementXp.common} · rare ${m.achievementXp.rare} · legendary ${m.achievementXp.legendary}; at most ${m.achievementRelease} a game day reaches the season, the rest waits`],
        ['Expected XP of a normal game', expectedGameXp(m).toFixed(1)],
        ['Fastest possible season (cap every day)', `${farm.days} game days`],
        ['Free track', `${Object.keys(m.free).length} rewards: ${count(m.free, 'common')} common, ${count(m.free, 'rare')} rare (levels ${levelsOf(m.free, 'rare')}), ${count(m.free, 'legendary')} legendary (level ${levelsOf(m.free, 'legendary')})`],
        ['Premium track', `${Object.keys(m.premium).length} rewards: ${count(m.premium, 'common')} common, ${count(m.premium, 'rare')} rare (levels ${levelsOf(m.premium, 'rare')}), ${count(m.premium, 'legendary')} legendary (levels ${levelsOf(m.premium, 'legendary')})`],
        ['Season assets needed', `${Object.keys(m.free).length + Object.keys(m.premium).length}`],
      ],
    ),
    '',
    '**Worked examples**',
    '',
    examples(m),
    '',
    '**Eight weeks** (level reached at the end; "done" is the week the last level is reached)',
    '',
    table(
      ['Player', 'Without achievements', 'With achievements', 'Achievement XP in the season', 'Share of XP from achievements'],
      sims.map(([a, b]) => [
        b.player.label,
        `level ${a.weeks[7].level} (${pct(a.share)})${a.completedWeek ? `, done in week ${a.completedWeek}` : ''}`,
        `level ${b.weeks[7].level} (${pct(b.share)})${b.completedWeek ? `, done in week ${b.completedWeek}` : ''}`,
        n(b.weeks[7].achievementXp),
        pct(b.weeks[7].achievementXp / b.weeks[7].total),
      ]),
    ),
    '',
    '**Week by week** (level with achievements, level without in brackets)',
    '',
    table(
      ['Player', ...Array.from({ length: 8 }, (_, i) => `W${i + 1}`)],
      sims.map(([a, b]) => [b.player.label, ...b.weeks.map((w, i) => `${w.level} (${a.weeks[i].level})`)]),
    ),
    '',
    `<details><summary>Every level of model ${m.id}</summary>`,
    '',
    table(['Level', 'XP for this level', 'Cumulative XP', 'Increase'], levels.map((r) => [r.level, r.need, n(r.cumulative), r.increase ? `+${r.increase}` : '–'])),
    '',
    '</details>',
  ];
  return out.join('\n');
}

export function renderGenerated() {
  const compare = table(
    ['', ...MODELS.map((m) => `${m.id}: ${m.name}`)],
    [
      ['Levels', ...MODELS.map((m) => m.levels)],
      ['Total XP', ...MODELS.map((m) => n(seasonTotal(m)))],
      ['Last level needs', ...MODELS.map((m) => levelTable(m).at(-1)!.need)],
      ['Short / medium / long game', ...MODELS.map((m) => `${m.base.short} / ${m.base.medium} / ${m.base.long}`)],
      ['Win bonus', ...MODELS.map((m) => `+${pct(m.winBonus)}`)],
      ['Daily cap', ...MODELS.map((m) => n(m.dailyCap))],
      ['Fastest season', ...MODELS.map((m) => `${farmer(m).days} days`)],
      ['Rewards free / premium', ...MODELS.map((m) => `${Object.keys(m.free).length} / ${Object.keys(m.premium).length}`)],
      ...PLAYERS.map((p) => [
        `${p.label}, with achievements`,
        ...MODELS.map((m) => {
          const s = simulate(m, p, achievementXp(m));
          return s.completedWeek ? `done in week ${s.completedWeek}` : `level ${s.weeks[7].level} of ${m.levels}`;
        }),
      ]),
    ],
  );
  const games = table(
    ['Game', 'Length', 'No XP below', 'Full XP from', 'Winner bonus', 'Normal end'],
    GAME_PROFILES.map((g) => [g.id, g.length + (g.estimated ? ' (est.)' : ''), `${g.floor} min`, `${g.full} min`, g.win === 'room' ? 'room win' : g.win === 'solved' ? 'solved' : '–', g.end]),
  );
  const a = model('A');
  const catalog = table(
    ['Id', 'Name', 'Rarity', 'Condition', 'Real accounts', 'Kind', 'Needs', `XP (A / B / C)`],
    PROPOSED_ACHIEVEMENTS.map((x) => [
      `\`${x.id}\`${x.existing ? ' (existing)' : ''}${x.secret ? ' (hidden)' : ''}`,
      x.name,
      x.rarity,
      x.condition,
      x.accounts ? 'yes' : 'no',
      x.kind,
      x.needs === 'sessions' ? 'verified sessions' : 'sessions + room ledger',
      MODELS.map((m) => m.achievementXp[x.rarity]).join(' / '),
    ]),
  );
  const totals = (['common', 'rare', 'legendary'] as const).map((r) => `${PROPOSED_ACHIEVEMENTS.filter((x) => x.rarity === r).length} ${r}`).join(', ');
  const farm = MODELS.map((m) => {
    const f = farmer(m);
    return [m.id, f.perGame, f.gamesPerDay, `${f.minutesPerDay} min`, `${f.days} days`];
  });
  return [
    '### Comparison',
    '',
    compare,
    '',
    `Simulation assumptions (not measured data): ${pct(MIX.short)} short, ${pct(MIX.medium)} medium, ${pct(MIX.long)} long games; ${pct(MIX.room)} of games in a room, ${pct(MIX.roomWithWinner)} of those with a winner, won ${pct(MIX.winRate)} of the time; every game played to its full length; games spread evenly over the week's game nights (5 a week: 1 night, 10: 2, 20: 3, 40: 4). The achievements a player unlocks follow from the same play (see \`statsAfter\`). A new account in its first season; later seasons get less achievement XP, because each achievement pays out once per account.`,
    '',
    ...MODELS.map(modelSection).flatMap((s) => [s, '']),
    '### Farming, by model',
    '',
    'Best case for a farmer: Speed, the shortest game, at exactly its full length and with no win bonus, alternating games so the repeat rule never applies.',
    '',
    table(['Model', 'XP per game', 'Games to hit the cap', 'Real time per day', 'Fastest season'], farm),
    '',
    '### Game lengths',
    '',
    games,
    '',
    '### Achievement catalog',
    '',
    `${PROPOSED_ACHIEVEMENTS.length} achievements: ${totals}. All of them together are worth ${MODELS.map((m) => `${n(PROPOSED_ACHIEVEMENTS.reduce((s, x) => s + m.achievementXp[x.rarity], 0))} XP in ${m.id}`).join(', ')} (once per account, ever). Model ${a.id} season total for scale: ${n(seasonTotal(a))}.`,
    '',
    catalog,
  ].join('\n');
}
