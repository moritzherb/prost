import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import { nightRunning } from '../lib/storage';
import BigButton from './BigButton';

/** While a Game Night is on: the way back to it, from a game's end screen or its quit sheet. */
export default function BackToNight() {
  if (!nightRunning()) return null;
  return (
    <BigButton variant="glass" onClick={() => navigate(paths.hub('game-nights'))}>
      {t('Back to Game night')}
    </BigButton>
  );
}
