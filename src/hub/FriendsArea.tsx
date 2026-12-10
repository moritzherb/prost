import Friends from '../components/Friends';
import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import { cloudOn } from '../net/cloud';
import { useShareNote } from '../lib/share';
import { inviteMessage } from '../screens/Settings';
import Social from './Social';
import { HubPage, HubRow, HubSection } from './HubPage';

/** Friends (spec §7.2, 3): your code, the friends you've added, playing together and inviting. Free. */
export default function FriendsArea() {
  const [note, invite] = useShareNote();
  return (
    <HubPage title={t('Friends')} lead={t('Play together, each on their own phone. Adding and inviting friends is free.')}>
      <HubSection>
        <HubRow icon="people" label={t('Play together')} hint={t('Host a room, or join one with its code')} onClick={() => navigate(paths.room, paths.hub('friends'))} />
        <HubRow icon="share" label={t('Invite friends')} hint={note === 'copied' ? t('Link copied ✓') : note === 'failed' ? t('Couldn’t copy') : t('Send them a link to prost!')} onClick={() => void invite(inviteMessage())} />
      </HubSection>
      {cloudOn ? (
        <Social />
      ) : (
        // No backend in this build: the friends kept on this phone, as before.
        <section className="section hub-section">
          <h2 className="section-title">{t('Your friends')}</h2>
          <Friends />
        </section>
      )}
    </HubPage>
  );
}
