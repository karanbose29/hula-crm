interface PipelineLike {
  id: string;
  recordType?: string;
}

export function movablePipelines<T extends PipelineLike>(pipelines: T[], currentId: string): T[] {
  const current = pipelines.find((p) => p.id === currentId);
  if (current === undefined) return [];
  if (current.recordType === undefined) return [current];
  const others = pipelines.filter((p) => p.id !== currentId && p.recordType === current.recordType);
  return [current, ...others];
}
