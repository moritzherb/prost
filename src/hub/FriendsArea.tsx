import Friends from '../components/Friends';
import { t } from '../i18n';
import { cloudOn } from '../net/cloud';
import Social from './Social';
import { HubPage } from './HubPage';

/** Friends (spec §7.2, 3): your code, and the friends you've added. Without a backend in this build: the friends kept on this phone. */
export default function FriendsArea() {
  return <HubPage title={t('Friends')}>{cloudOn ? <Social /> : <Friends />}</HubPage>;
}
