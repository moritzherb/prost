import type { ComponentProps } from 'react';
import { t } from '../i18n';
import { CloseIcon, SearchIcon } from './Icons';

/**
 * The search bar of the settings, the home screen, the App Library and the drawer: the same one
 * everywhere, an iPhone's or an Android phone's (`.search-pill`: apple.css, material.css). Where it
 * stands is the place's own matter. Bars that only open a search have the class, not a field.
 */
export default function SearchPill({ onClear, ...input }: ComponentProps<'input'> & { onClear: () => void }) {
  return (
    <label className="search-pill">
      <SearchIcon />
      <input type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} {...input} />
      {input.value && (
        // Without taking the focus: the keyboard stays.
        <button type="button" className="search-x" aria-label={t('Clear')} onMouseDown={(e) => e.preventDefault()} onClick={onClear}>
          <CloseIcon />
        </button>
      )}
    </label>
  );
}
