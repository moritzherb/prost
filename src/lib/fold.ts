import { reducedMotion } from './cardFly';
import { EASE_OUT } from './listMotion';

/*
 * Setup screens: every settings group ("House rules", "Rules", "Teams" …) folds under its title and
 * opens on a tap, so a setup shows a few quiet lines instead of every option at once. They all start closed. Done here, for all games alike: a title is
 * marked up as a button (role, aria-expanded) and a class on its section does the folding (css).
 */
const SECTIONS = '.play-screen:has(.sticky-action) .section';

function enhance() {
  document.querySelectorAll<HTMLElement>(SECTIONS).forEach((section) => {
    const title = section.querySelector<HTMLElement>(':scope > .section-title');
    if (!title || section.classList.contains('no-fold')) return;
    // A group with nothing in it is not shown (locked Premium options still are: free players see what they miss).
    const rest = Array.from(section.children).filter((c) => c !== title);
    section.hidden = rest.every((c) => !c.textContent?.trim() && !c.querySelector('svg,img,button,input'));
    if (section.dataset.fold) {
      const sum = title.querySelector<HTMLElement>('.fold-sum');
      const text = summary(section);
      if (sum && sum.textContent !== text) sum.textContent = text;
      return;
    }
    section.dataset.fold = '1';
    const sum = document.createElement('span');
    sum.className = 'fold-sum';
    sum.textContent = summary(section);
    title.append(sum);
    section.classList.add('fold');
    section.classList.add('folded');
    title.setAttribute('role', 'button');
    title.setAttribute('tabindex', '0');
    title.setAttribute('aria-expanded', 'false');
  });
}

/** What is picked in a group, in a few words (shown beside its title while it is closed). */
function summary(section: HTMLElement): string {
  // A section can say its own short summary (data-fold-sum) where its picks are too many to list.
  if (section.dataset.foldSum != null) return section.dataset.foldSum;
  const out: string[] = [];
  section.querySelectorAll<HTMLElement>('[role=radio][aria-checked=true], [role=switch][aria-checked=true]').forEach((el) => {
    if (el.closest('.premium-locked')) return;
    const text = (el.querySelector('.setting-label')?.textContent ?? el.textContent ?? '').trim();
    if (text) out.push(text);
  });
  section.querySelectorAll<HTMLElement>('.nf-stepper').forEach((el) => {
    const v = el.querySelector('output')?.textContent?.trim();
    const l = el.querySelector('.nf-opt-label')?.textContent?.trim();
    if (v && l) out.push(`${l} ${v}`);
  });
  return out.join(', ');
}

/** What moves as a group opens: everything beside it. A wrapper without a box of its own (display:
 *  contents, Trash's dealer pick) can't glide, so its parts do. */
export const movers = (parent: Element) =>
  [...parent.children]
    .flatMap((c) => (getComputedStyle(c).display === 'contents' ? [...c.children] : [c]))
    .filter((c): c is HTMLElement => c instanceof HTMLElement);

function toggle(title: HTMLElement) {
  const section = title.closest<HTMLElement>('.section.fold');
  if (!section) return;
  // A setup stands in the middle of the screen (global.css .bd), so a group opening or closing moves
  // everything by half its height: in one frame that was a jump. They glide there instead, and what
  // opens fades in; where everything ends up is the same.
  const moved = section.parentElement ? movers(section.parentElement) : [];
  const was = moved.map((c) => c.getBoundingClientRect().top);
  const folded = section.classList.toggle('folded');
  title.setAttribute('aria-expanded', String(!folded));
  if (reducedMotion() || typeof section.animate !== 'function') return;
  moved.forEach((c, i) => {
    const dy = was[i] - c.getBoundingClientRect().top;
    if (Math.abs(dy) >= 1) c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 240, easing: EASE_OUT });
  });
  if (!folded)
    for (const c of section.children)
      if (c !== title) c.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE_OUT });
}

export function watchFolds() {
  if (typeof document === 'undefined') return;
  let queued = false;
  const run = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      enhance();
    });
  };
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-checked', 'data-fold-sum'], characterData: true });
  document.addEventListener('click', (e) => {
    const title = (e.target as Element | null)?.closest<HTMLElement>('.section.fold > .section-title');
    if (title) toggle(title);
    // Capture phase: a sheet that stops clicks reaching the page must not stop its own groups opening.
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const title = (e.target as Element | null)?.closest<HTMLElement>('.section.fold > .section-title');
    if (title && e.target === title) {
      e.preventDefault();
      toggle(title);
    }
  });
  run();
}
