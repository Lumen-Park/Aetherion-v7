// The phone's keychain only takes 2 KB, so keep the start of every id.
const SHORT = 8;
const MOST = 200;

const short = (id) => id.slice(0, SHORT);

export const shortList = (ids) => ids.slice(0, MOST).map(short).join(',');

/** Tasks that weren't in the saved list. Without a list nothing is new. */
export const freshOnes = (saved, ids) => {
  if (saved == null) return [];
  const before = saved.split(',');
  return ids.slice(0, MOST).filter((id) => !before.includes(short(id)));
};
