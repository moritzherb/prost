import { useEffect, useState } from 'react';
import Dice, { fill } from '../components/Dice';
import { t } from '../i18n';
import { fetchGameReward, type GameReward as Reward } from './ads';

/**
 * On a game's end screen, once the server took the finish: what the game earned. It is collected on
 * the home screen, where the optional ad is offered too (RewardPanel.tsx).
 */
export default function GameReward({ session }: { session: string }) {
  const [reward, setReward] = useState<Reward | null>(null);
  useEffect(() => {
    let live = true;
    fetchGameReward(session).then((r) => live && setReward(r), () => {});
    return () => {
      live = false;
    };
  }, [session]);

  if (!reward) return null;
  const day = reward.day !== null && fill(t('{amount} for the first game of the day'), { amount: <Dice n={reward.day} sign size="compact" /> });
  return (
    <div className="game-reward">
      <p className="game-reward-coins">
        {reward.coins > 0 && (
          <span className="coins-amount up">
            <Dice n={reward.coins} sign />
          </span>
        )}
        {day && <span className="fine-print">{reward.coins > 0 && ' · '}{day}</span>}
      </p>
      {reward.waiting && <p className="fine-print">{t('Waiting for you on the home screen.')}</p>}
    </div>
  );
}
