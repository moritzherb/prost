import { findGame } from '../games/registry';
import { GameGlyph, IconArt } from '../home/AppIcon';
import { t } from '../i18n';

/** A phone that waits for the host: the game's icon as on the home screen, its name, and what it waits for. */
export default function Waiting({ game: id, title, text }: { game: string; title?: string; text: string }) {
  const game = findGame(id)!;
  return (
    <div className="connecting">
      <IconArt color={game.color} size="lg">
        <GameGlyph game={game} />
      </IconArt>
      <h2 className="bd-title">{title ?? t(game.name)}</h2>
      <p className="lead">{text}</p>
    </div>
  );
}
