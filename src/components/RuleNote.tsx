import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { t, tx } from '../i18n';
import { pick } from '../lib/random';
import BigButton from './BigButton';
import './RuleNote.css';

const IDEAS = [
  tx('e.g. Everyone with glasses drinks'),
  tx('e.g. The youngest gives out 2 sips'),
  tx('e.g. Only ask questions for one round'),
  tx('e.g. Everyone wearing black drinks'),
  tx('e.g. Last one to touch the floor drinks'),
  tx('e.g. Swap seats with someone'),
  tx('e.g. No first names until your next turn'),
  tx('e.g. Show your best dance move'),
  tx('e.g. The player on your left drinks'),
  tx('e.g. Say a tongue twister or drink 2'),
  tx('e.g. Talk in an accent for one round'),
  tx('e.g. Everyone with a pet drinks'),
];
let last = '';
const idea = () => (last = pick(IDEAS.filter((x) => x !== last)));

/**
 * The note a player writes a rule of their own on (the squares of Rows, Pizza Box's circles). It
 * lies over the game, in the middle of the screen. Nothing under it moves when the note comes, while
 * someone types, or when it goes (`data-still`: lib/keyboard.ts); only the note makes way for the
 * keyboard (`data-lift`).
 */
export default function RuleNote({ title, sub, max, color, onSave }: { title: string; sub?: string; max: number; color: string; onSave: (rule: string) => void }) {
  const [rule, setRule] = useState('');
  const [eg] = useState(idea);
  const field = useRef<HTMLTextAreaElement>(null);
  // As high as its lines, in the middle of the field.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [rule]);
  return (
    <div className="rule-note-over" data-still>
      <section className="rule-note" data-lift style={{ '--note': color } as CSSProperties} role="dialog" aria-label={title}>
        <h2 className="rule-note-title">{title}</h2>
        {sub && <p className="rule-note-sub">{sub}</p>}
        <label className="rule-note-field">
          <textarea ref={field} rows={1} value={rule} maxLength={max} enterKeyHint="done" aria-label={t('Your rule')} onChange={(e) => setRule(e.target.value)} />
          {!rule && <span className="rule-note-eg">{t(eg)}</span>}
        </label>
        <BigButton size="lg" disabled={!rule.trim()} onClick={() => onSave(rule)}>
          {t('Save the rule')}
        </BigButton>
      </section>
    </div>
  );
}
