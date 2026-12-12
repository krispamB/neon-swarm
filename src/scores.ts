export const TOP_N = 10;

export interface ScoreEntry {
  id: number;
  name: string;
  score: number;
  wave: number;
}

export interface SubmitResult {
  id: number | null;
  rank: number | null;
  scores: ScoreEntry[];
}

const OFFLINE_SCORES = "neon-swarm-offline-scores";

export async function fetchScores(): Promise<ScoreEntry[]> {
  try {
    if (document.documentElement.hasAttribute("data-offline")) {
      return JSON.parse(localStorage.getItem(OFFLINE_SCORES) ?? "[]") as ScoreEntry[];
    }
    const res = await fetch("/api/scores");
    if (!res.ok) return [];
    const data = (await res.json()) as { scores?: ScoreEntry[] };
    return data.scores ?? [];
  } catch {
    return [];
  }
}

export async function submitScore(name: string, score: number, wave: number): Promise<SubmitResult> {
  try {
    if (document.documentElement.hasAttribute("data-offline")) {
      const scores = await fetchScores();
      const id = Date.now();
      const entry = { id, name, score, wave };
      scores.push(entry);
      scores.sort((a, b) => b.score - a.score);
      const top = scores.slice(0, TOP_N);
      localStorage.setItem(OFFLINE_SCORES, JSON.stringify(top));
      return { id, rank: top.includes(entry) ? top.indexOf(entry) + 1 : null, scores: top };
    }
    const res = await fetch("/api/scores", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, score, wave }),
    });
    if (!res.ok) return { id: null, rank: null, scores: [] };
    return (await res.json()) as SubmitResult;
  } catch {
    return { id: null, rank: null, scores: [] };
  }
}

/** Arcade rule: the board holds TOP_N entries; you must beat the last one to get in. */
export function qualifies(score: number, scores: ScoreEntry[]): boolean {
  if (score <= 0) return false;
  if (scores.length < TOP_N) return true;
  return score > scores[scores.length - 1]!.score;
}
