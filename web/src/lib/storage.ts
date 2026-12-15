import "server-only";
import { statfs } from "node:fs/promises";
import { homedir } from "node:os";
import { existsSync } from "node:fs";

export type StorageStatus = { freeGb: number; level: "ok" | "warning" | "critical"; root: string; warnGb: number; criticalGb: number };

/** Free space where assets are stored (same disk as ASSETS_ROOT). */
export async function storageStatus(): Promise<StorageStatus> {
  const root = (process.env.ASSETS_ROOT ?? "~/AIVideoFactory-Assets").replace(/^~(?=\/|$)/, homedir());
  const warnGb = Number(process.env.STORAGE_WARN_GB ?? 50);
  const criticalGb = Number(process.env.STORAGE_CRITICAL_GB ?? 20);
  const s = await statfs(existsSync(root) ? root : homedir());
  const freeGb = (s.bavail * s.bsize) / 1024 ** 3;
  const level = freeGb < criticalGb ? "critical" : freeGb < warnGb ? "warning" : "ok";
  return { freeGb, level, root: root.replace(homedir(), "~"), warnGb, criticalGb };
}
