export interface Trail {
  order: number[];
  // One bit per rescue shuttle, so a checkpoint restores the correct wrecks.
  rescued: number;
  lost: number;
  opened: boolean;
}

export interface Progress {
  // Per sector: 0–3 completed objectives, 4 after extraction.
  checkpoints: number[];
  memories: number[];
  trails: Trail[];
}

function mask(n: unknown) {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0;
}

function restore(stage: number, level: number, trail?: Trail): Trail {
  const count = Math.min(3, stage);
  const order = trail?.order;
  const valid =
    Array.isArray(order) &&
    order.length === count &&
    new Set(order).size === count &&
    order.every(
      (id, i) => Number.isInteger(id) && id >= 0 && id <= 2 && (level !== 4 || id !== 2 || i === 2),
    );
  const rescued = mask(trail?.rescued);
  return {
    order: valid ? [...order] : Array.from({ length: count }, (_, i) => i),
    opened: trail?.opened === true,
    rescued,
    lost: mask(trail?.lost) & ~rescued,
  };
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
  const trails = checkpoints.map((stage, i) => restore(stage, i, value?.trails?.[i]));
  return { checkpoints, memories, trails };
}

export function survivors(t: Trail) {
  return (t.rescued & 1) + (t.rescued >> 1);
}

// Resolve simultaneous saves as whole runs. Never combine two different routes
// into a checkpoint nobody played. The tie-breaker must converge on both devices.
function bestTrail(a: Progress, b: Progress, i: number) {
  const x = a.trails[i]!,
    y = b.trails[i]!;
  const stage = a.checkpoints[i]!;
  if (stage !== b.checkpoints[i]) return stage > b.checkpoints[i]! ? x : y;
  const outcomes = (t: Trail) =>
    Number(Boolean((t.lost | t.rescued) & 1)) + Number(Boolean((t.lost | t.rescued) & 2));
  // Preserve decisions in progress. On replay keep the best evacuation record.
  const comparison =
    stage === 4
      ? survivors(x) - survivors(y) || outcomes(y) - outcomes(x)
      : outcomes(x) - outcomes(y) || survivors(x) - survivors(y);
  if (comparison) return comparison > 0 ? x : y;
  const key = (t: Trail) => [Number(t.opened), t.rescued, t.lost, ...t.order].join("");
  return key(x) >= key(y) ? x : y;
}

export function merge(a: Progress, b: Progress): Progress {
  return progress({
    checkpoints: a.checkpoints.map((stage, i) => Math.max(stage, b.checkpoints[i]!)),
    trails: a.trails.map((_, i) => bestTrail(a, b, i)),
    memories: [...a.memories, ...b.memories],
  });
}

export function unlocked(save: Progress) {
  const index = save.checkpoints.findIndex((stage) => stage < 4);
  return index < 0 ? 4 : index;
}
