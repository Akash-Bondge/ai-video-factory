// Script blocks, duration estimates and a line diff. No imports, so Node's test runner can load it directly.

export type BlockType = "scene" | "narration" | "dialogue" | "description";
export type Block = { type: BlockType; text: string; character_id?: string | null };
export const BLOCK_LABELS: Record<BlockType, string> = {
  scene: "Scene heading",
  narration: "Narration",
  dialogue: "Dialogue",
  description: "Scene description",
};

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

export type SceneEstimate = { index: number; heading: string; words: number; seconds: number };

/** Speaking time per scene (narration + dialogue only), same formula as the database breakdown. */
export function estimate(blocks: Block[], wordsPerMinute: number): { scenes: SceneEstimate[]; totalSeconds: number; untitledWords: number } {
  const scenes: SceneEstimate[] = [];
  let untitledWords = 0;
  for (const b of blocks) {
    if (b.type === "scene") {
      scenes.push({ index: scenes.length + 1, heading: b.text.trim() || `Scene ${scenes.length + 1}`, words: 0, seconds: 0 });
    } else if (b.type === "narration" || b.type === "dialogue") {
      const w = wordCount(b.text);
      if (scenes.length) scenes[scenes.length - 1].words += w;
      else untitledWords += w;
    }
  }
  for (const s of scenes) s.seconds = s.words ? Math.min(3600, Math.max(1, Math.round((s.words * 600) / wordsPerMinute) / 10)) : 0;
  const pauses = Math.max(0, scenes.length - 1); // about one second between scenes
  const totalSeconds = Math.round((scenes.reduce((a, s) => a + s.seconds, 0) + pauses + (untitledWords * 60) / wordsPerMinute) * 10) / 10;
  return { scenes, totalSeconds, untitledWords };
}

/** Plain-text rendering used for comparing versions. */
export function toLines(blocks: Block[], names: Record<string, string> = {}): string[] {
  return blocks.flatMap((b) => {
    const prefix =
      b.type === "scene" ? "## " : b.type === "dialogue" ? `${(b.character_id && names[b.character_id]) || "Character"}: ` :
      b.type === "description" ? "[" : "";
    const suffix = b.type === "description" ? "]" : "";
    const lines = b.text.split("\n");
    return lines.map((l, i) => (i === 0 ? prefix : "") + l + (i === lines.length - 1 ? suffix : ""));
  });
}

export type DiffLine = { kind: "same" | "added" | "removed"; text: string };

/** Line diff by longest common subsequence. Fine for scripts (up to a few thousand lines). */
export function diffLines(a: string[], b: string[]): DiffLine[] {
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ kind: "same", text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ kind: "removed", text: a[i++] });
    else out.push({ kind: "added", text: b[j++] });
  }
  while (i < n) out.push({ kind: "removed", text: a[i++] });
  while (j < m) out.push({ kind: "added", text: b[j++] });
  return out;
}

export function formatSeconds(s: number): string {
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return m ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
}
