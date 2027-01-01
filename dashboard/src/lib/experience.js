export function localMoment(date = new Date(), locale, timeZone) {
  const options = timeZone ? { timeZone } : {};
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      ...options,
      hour: "numeric",
      hourCycle: "h23",
    }).format(date),
  );
  const period =
    hour >= 5 && hour < 12
      ? "morning"
      : hour >= 12 && hour < 17
        ? "afternoon"
        : "evening";
  const prompts = {
    morning: "A fresh perspective for the day ahead.",
    afternoon: "Make room for your next big idea.",
    evening: "A quiet moment. An extraordinary possibility.",
  };
  return {
    period,
    greeting: `Good ${period}`,
    prompt: prompts[period],
    time: new Intl.DateTimeFormat(locale, {
      ...options,
      hour: "2-digit",
      minute: "2-digit",
    }).format(date),
    date: new Intl.DateTimeFormat(locale, {
      ...options,
      weekday: "long",
      month: "short",
      day: "numeric",
    }).format(date),
    zone:
      timeZone ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      "Local time",
  };
}
