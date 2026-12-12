export interface Progress {
  // Per sector: 0 is untouched, 1–3 are objectives, 4 is extraction.
  checkpoints: number[];
  memories: number[];
}

export function progress(value?: Partial<Progress> & { unlocked?: number; cleared?: boolean }): Progress {
  const checkpoints = Array.from({ length: 5 }, (_, level) => {
    const stage = value?.checkpoints?.[level];
    if (value?.cleared === true || level < (value?.unlocked ?? 0)) return 4;
    return typeof stage === "number" && Number.isInteger(stage) && stage >= 0 && stage <= 4 ? stage : 0;
  });
  const memories = checkpoints
    .map((_, i) => i)
    .filter((i) => Array.isArray(value?.memories) && value.memories.includes(i));
  return { checkpoints, memories };
}

export function merge(a: Progress, b: Progress): Progress {
  return progress({
    checkpoints: a.checkpoints.map((stage, i) => Math.max(stage, b.checkpoints[i]!)),
    memories: [...a.memories, ...b.memories],
  });
}

export function unlocked(save: Progress) {
  const index = save.checkpoints.findIndex((stage) => stage < 4);
  return index < 0 ? 4 : index;
}
