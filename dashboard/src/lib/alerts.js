/** The votes aren't in it, you say what you think before you see them. */
export const WAITING = {
  title: "A task needs you",
  body: "The judges have voted. What do you think?",
};

/** Tasks that started waiting for you since the last look. The first look
 * (`before` is null) doesn't count. */
export const newlyWaiting = (before, now) =>
  before ? now.filter((id) => !before.includes(id)) : [];
