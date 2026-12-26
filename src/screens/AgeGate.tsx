import { lazy, Suspense, useState } from 'react';
import BigButton from '../components/BigButton';
import { t } from '../i18n';
import { openLegal } from '../lib/legal';
import { storeSafe } from '../lib/native';

// The cards are drawn by the games' own code, which the app's first download stays free of.
const AgeCards = lazy(() => import('./AgeCards'));

export default function AgeGate({ onConfirm }: { onConfirm: () => void }) {
  const [tooYoung, setTooYoung] = useState(false);

  // Both texts are always there, one of them unseen: the cards over them don't move when they change places.
  return (
    <main className="screen gate">
      <Suspense fallback={<div className="gate-pile" />}>
        <AgeCards young={tooYoung} />
      </Suspense>
      <div className="gate-foot">
        <div className="gate-ask" inert={tooYoung}>
          <h1>{t('Are you of legal drinking age?')}</h1>
          {/* The store app says right away that any drink works: Apple rejects apps that push drinking (rule 1.4.3). */}
          {storeSafe && <p>{t('Includes party games for adults. You don’t need alcohol to play.')}</p>}
          <div className="gate-legal">
            <button type="button" onClick={() => openLegal('terms')}>
              {t('Terms of use')}
            </button>
            <button type="button" onClick={() => openLegal()}>
              {t('Privacy policy')}
            </button>
          </div>
          <div className="gate-actions">
            <BigButton variant="glass" size="xl" onClick={() => setTooYoung(true)}>
              {t('Not yet')}
            </BigButton>
            <BigButton size="xl" onClick={onConfirm}>
              {t('Yes')}
            </BigButton>
          </div>
        </div>
        <div className="gate-ask" inert={!tooYoung}>
          <h1>{t('No worries.')}</h1>
          <p>{t('Come back when you’re old enough. Juice is great too.')}</p>
          <div className="gate-actions">
            <BigButton variant="glass" size="xl" onClick={() => setTooYoung(false)}>
              {t('Go back')}
            </BigButton>
          </div>
        </div>
      </div>
    </main>
  );
}
