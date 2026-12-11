export interface StageSize {
  stageId: string;
  deals: number;
}

export function allocateSample(stages: StageSize[], size: number): Map<string, number> {
  const live = stages.filter((s) => s.deals > 0);
  const quotas = new Map(live.map((s) => [s.stageId, 1]));
  let left =
    Math.min(
      size,
      live.reduce((n, s) => n + s.deals, 0),
    ) - live.length;
  while (left > 0) {
    let best: StageSize | undefined;
    let bestGap = 0;
    for (const s of live) {
      const gap = s.deals / ((quotas.get(s.stageId) ?? 0) + 1);
      if ((quotas.get(s.stageId) ?? 0) < s.deals && gap > bestGap) {
        best = s;
        bestGap = gap;
      }
    }
    if (best === undefined) break;
    quotas.set(best.stageId, (quotas.get(best.stageId) ?? 0) + 1);
    left -= 1;
  }
  return quotas;
}
