import { Box3, Vector3 } from "three";

const CELL = 4;
const CLEARANCE = 2;
const MIN = [-180, -80, -160] as const;
const MAX = [180, 80, 160] as const;
const X_COUNT = (MAX[0] - MIN[0]) / CELL + 1;
const Y_COUNT = (MAX[1] - MIN[1]) / CELL + 1;
const Z_COUNT = (MAX[2] - MIN[2]) / CELL + 1;
const XY_COUNT = X_COUNT * Y_COUNT;
const CELL_COUNT = XY_COUNT * Z_COUNT;
const LIMITS = [X_COUNT, Y_COUNT, Z_COUNT] as const;
const DIRECTIONS = [1, X_COUNT, XY_COUNT] as const;
const DIRECTIONS_MASK = [1, 2, 4] as const;

interface QueueEntry {
  node: number;
  cost: number;
  priority: number;
}

class Queue {
  private entries: QueueEntry[] = [];

  push(entry: QueueEntry): void {
    let index = this.entries.length;
    this.entries.push(entry);
    while (index > 0) {
      const parentIndex = (index - 1) >> 1;
      const parent = this.entries[parentIndex]!;
      if (parent.priority <= entry.priority) break;
      this.entries[index] = parent;
      index = parentIndex;
    }
    this.entries[index] = entry;
  }

  pop(): QueueEntry | undefined {
    const first = this.entries[0];
    const last = this.entries.pop();
    const size = this.entries.length;
    if (!last || size === 0) return first;
    let index = 0;
    let childIndex = 1;
    while (childIndex < size) {
      if (
        childIndex + 1 < size &&
        this.entries[childIndex + 1]!.priority < this.entries[childIndex]!.priority
      ) {
        childIndex++;
      }
      const child = this.entries[childIndex]!;
      if (last.priority <= child.priority) break;
      this.entries[index] = child;
      index = childIndex;
      childIndex = index * 2 + 1;
    }
    this.entries[index] = last;
    return first;
  }
}

function index(x: number, y: number, z: number): number {
  return x + y * X_COUNT + z * XY_COUNT;
}

function coordinates(node: number): [number, number, number] {
  return [node % X_COUNT, Math.floor(node / X_COUNT) % Y_COUNT, Math.floor(node / XY_COUNT)];
}

function gridPoint(node: number): Vector3 {
  const [x, y, z] = coordinates(node);
  return new Vector3(MIN[0] + x * CELL, MIN[1] + y * CELL, MIN[2] + z * CELL);
}

function inBounds(point: Vector3): boolean {
  return (
    point.x >= MIN[0] &&
    point.x <= MAX[0] &&
    point.y >= MIN[1] &&
    point.y <= MAX[1] &&
    point.z >= MIN[2] &&
    point.z <= MAX[2]
  );
}

function intersects(box: Box3, start: Vector3, end: Vector3): boolean {
  let enter = 0;
  let leave = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const origin = start[axis];
    const delta = end[axis] - origin;
    if (delta === 0) {
      if (origin < box.min[axis] || origin > box.max[axis]) return false;
      continue;
    }
    const near = (box.min[axis] - origin) / delta;
    const far = (box.max[axis] - origin) / delta;
    enter = Math.max(enter, Math.min(near, far));
    leave = Math.min(leave, Math.max(near, far));
    if (enter > leave) return false;
  }
  return true;
}

export class Navigation {
  private readonly obstacles: Box3[];
  private readonly blockedEdges = new Uint8Array(CELL_COUNT);
  private readonly cost = new Float64Array(CELL_COUNT);
  private readonly parent = new Int32Array(CELL_COUNT);
  private readonly visited = new Uint32Array(CELL_COUNT);
  private generation = 0;

  constructor(blocks: Box3[]) {
    this.obstacles = blocks
      .filter((block) => !block.isEmpty())
      .map((block) => block.clone().expandByScalar(CLEARANCE));
    for (const box of this.obstacles) {
      for (const axis of [0, 1, 2] as const) {
        // Mark each positive-axis edge whose segment overlaps the padded box.
        const [minX, minY, minZ] = [0, 1, 2].map((i) => {
          const min = (box.min.getComponent(i) - MIN[i]!) / CELL;
          return Math.max(0, Math.ceil(min) - Number(i === axis));
        }) as [number, number, number];
        const [maxX, maxY, maxZ] = [0, 1, 2].map((i) => {
          const max = (box.max.getComponent(i) - MIN[i]!) / CELL;
          return Math.min(LIMITS[i]! - 1 - Number(i === axis), Math.floor(max));
        }) as [number, number, number];
        for (let z = minZ; z <= maxZ; z++) {
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const node = index(x, y, z);
              this.blockedEdges[node] = this.blockedEdges[node]! | DIRECTIONS_MASK[axis];
            }
          }
        }
      }
    }
  }

  /** Returns collision-free waypoints through to end, or an empty array if no route is available. */
  route(start: Vector3, end: Vector3): Vector3[] {
    if (!inBounds(start) || !inBounds(end)) return [];
    // The flight collider has round corners. At a grazing contact a pilot
    // can be inside the square padding used by the route planner. Step out
    // along the nearest face before trying to connect to the grid.
    const escape = this.escapePoint(start);
    if (escape) return [escape, ...this.route(escape, end)];
    const approach = this.escapePoint(end);
    if (approach) {
      const path = this.route(start, approach);
      return path.length ? [...path, end] : [];
    }
    if (this.clear(start, end)) return [end.clone()];

    const startNodes = this.connections(start);
    const endNodes = this.connections(end);
    if (startNodes.size === 0 || endNodes.size === 0) return [];

    const goal = end.toArray().map((value, axis) => (value - MIN[axis]!) / CELL);
    const estimate = ([x, y, z]: [number, number, number]): number =>
      Math.abs(x - goal[0]!) + Math.abs(y - goal[1]!) + Math.abs(z - goal[2]!);
    const queue = new Queue();
    const generation = ++this.generation;
    const enqueue = (node: number, cost: number, parent: number): void => {
      if (this.visited[node] === generation && this.cost[node]! <= cost) return;
      this.visited[node] = generation;
      this.cost[node] = cost;
      this.parent[node] = parent;
      const heuristic = estimate(coordinates(node));
      queue.push({ node, cost, priority: cost + heuristic * 1.01 });
    };
    for (const node of startNodes) enqueue(node, start.distanceTo(gridPoint(node)) / CELL, -1);

    for (let entry = queue.pop(); entry; entry = queue.pop()) {
      const { node, cost } = entry;
      if (this.cost[node] !== cost) continue;
      if (endNodes.has(node)) return this.smooth(start, end, node);
      const position = coordinates(node);
      for (const axis of [0, 1, 2] as const) {
        const next = node + DIRECTIONS[axis];
        const previous = node - DIRECTIONS[axis];
        const mask = DIRECTIONS_MASK[axis];
        if (position[axis] + 1 < LIMITS[axis] && !(this.blockedEdges[node]! & mask))
          enqueue(next, cost + 1, node);
        if (position[axis] > 0 && !(this.blockedEdges[previous]! & mask)) enqueue(previous, cost + 1, node);
      }
    }
    return [];
  }

  private escapePoint(point: Vector3) {
    const box = this.obstacles.find((b) => b.containsPoint(point));
    if (!box) return;
    const candidates: Vector3[] = [];
    for (const axis of ["x", "y", "z"] as const) {
      for (const offset of [box.min[axis] - 1, box.max[axis] + 1]) {
        const next = point.clone();
        next[axis] = offset;
        if (
          next.distanceTo(point) < 3.1 &&
          inBounds(next) &&
          !this.obstacles.some((b) => b.containsPoint(next))
        )
          candidates.push(next);
      }
    }
    return candidates.sort((a, b) => a.distanceToSquared(point) - b.distanceToSquared(point))[0];
  }

  private clear(start: Vector3, end: Vector3): boolean {
    return !this.obstacles.some((box) => intersects(box, start, end));
  }

  private connections(point: Vector3): Set<number> {
    const [x, y, z] = point.toArray().map((value, axis) => Math.round((value - MIN[axis]!) / CELL)) as [
      number,
      number,
      number,
    ];
    const nodes = new Set<number>();
    for (let iz = Math.max(0, z - 1); iz <= Math.min(Z_COUNT - 1, z + 1); iz++) {
      for (let iy = Math.max(0, y - 1); iy <= Math.min(Y_COUNT - 1, y + 1); iy++) {
        for (let ix = Math.max(0, x - 1); ix <= Math.min(X_COUNT - 1, x + 1); ix++) {
          const node = index(ix, iy, iz);
          if (this.clear(point, gridPoint(node))) nodes.add(node);
        }
      }
    }
    return nodes;
  }

  private smooth(start: Vector3, end: Vector3, node: number): Vector3[] {
    const reverse = [end.clone()];
    for (let current = node; current !== -1; current = this.parent[current]!) {
      reverse.push(gridPoint(current));
    }
    const waypoints: Vector3[] = [];
    let anchor = start;
    for (let remaining = reverse.length - 1; remaining >= 0; ) {
      let next = 0;
      while (next < remaining && !this.clear(anchor, reverse[next]!)) next++;
      anchor = reverse[next]!;
      waypoints.push(anchor);
      remaining = next - 1;
    }
    return waypoints;
  }
}
