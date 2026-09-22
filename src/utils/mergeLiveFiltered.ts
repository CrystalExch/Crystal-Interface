const idKey = (t: any) => String(t?.id ?? '').toLowerCase();

export const mergeLiveIntoServer = <T>(serverRows: T[], liveAll: T[], liveMatches: T[]): T[] => {
  const liveById = new Map(liveAll.map((t) => [idKey(t), t]));
  const matchIds = new Set(liveMatches.map(idKey));
  const kept = serverRows
    .filter((t) => !liveById.has(idKey(t)) || matchIds.has(idKey(t)))
    .map((t) => liveById.get(idKey(t)) ?? t);
  const keptIds = new Set(kept.map(idKey));
  return [...liveMatches.filter((t) => !keptIds.has(idKey(t))), ...kept];
};
