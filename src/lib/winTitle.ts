import { t } from '../i18n';

/** "Tom wins", or for several "Tom & Mia win". */
export const winTitle = (names: string[]) => (names.length > 1 ? t('{names} win', { names: names.join(' & ') }) : t('{name} wins', { name: names[0] ?? '' }));
