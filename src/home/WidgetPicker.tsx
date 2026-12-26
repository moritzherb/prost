import type { ReactNode } from 'react';
import Sheet from '../components/Sheet';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { cloudOn } from '../net/cloud';
import { newAlbum, type Widget } from './order';

/** The widgets there are to add, each as it will look: the ones on the home screen aren't among them,
 *  but there can be as many albums as one likes. */
export default function WidgetPicker({
  open,
  full,
  have,
  show,
  onPick,
  onClose,
}: {
  open: boolean;
  /** No room for another one. */
  full: boolean;
  have: Widget[];
  show: (w: Widget) => { node: ReactNode; label: string };
  onPick: (kind: string) => void;
  onClose: () => void;
}) {
  // (Stories come from the server: none in a build without one.)
  const kinds = ['crew', 'last', 'story', 'album'].filter((k) => !have.some((w) => w.id === `w:${k}`) && (k !== 'story' || cloudOn));
  return (
    <Sheet open={open} onClose={onClose} title={t('Add widget')} closeLabel={t('Cancel')}>
      {full ? (
        <p>{t('No room left on the home screen')}</p>
      ) : (
        <ul className="widget-picks">
          {kinds.map((kind) => {
            const { node, label } = show(kind === 'album' ? newAlbum([]) : { id: `w:${kind}` });
            return (
              <li key={kind}>
                {/* Only a picture of it: nothing in it can be pressed. */}
                <div className="os-widget" inert>
                  <div className="w-hold">{node}</div>
                </div>
                <span aria-hidden>{label}</span>
                <button
                  type="button"
                  className="widget-pick"
                  aria-label={label}
                  onClick={() => {
                    sfx.pop();
                    buzz();
                    onPick(kind);
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
