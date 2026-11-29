import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import type { RecheckResult } from "./types.js";

function onPath(cmd: string): boolean {
  try {
    execFileSync("which", [cmd], { stdio: "ignore", timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

function run(
  cmd: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
): { ok: boolean; out: string } {
  try {
    const out = execFileSync(cmd, args, {
      cwd,
      timeout: timeoutMs,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 1024 * 1024,
    }) as string;
    return { ok: true, out };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; status?: number };
    const out = `${err.stdout ?? ""}${err.stderr ?? ""}`.trim().slice(-2000);
    return { ok: false, out };
  }
}

/**
 * Optional live recheck: runs `lake build` when a Lean toolchain is
 * present. Missing toolchain is a clean skip, never a failure - the
 * static audit is the core, recheck is a bonus.
 */
export function runRecheck(dir: string): RecheckResult {
  const hasLean = onPath("lean");
  const hasLake = onPath("lake");
  if (!hasLean && !hasLake) {
    return {
      available: false,
      leanVersion: null,
      lakeBuild: "skipped",
      note: "recheck skipped: no Lean toolchain found (lean/lake not on PATH).",
    };
  }
  let leanVersion: string | null = null;
  if (hasLean) {
    const v = run("lean", ["--version"], dir, 15000);
    if (v.ok) leanVersion = v.out.trim().split("\n")[0] ?? null;
  }
  const hasLakefile =
    existsSync(`${dir}/lakefile.lean`) || existsSync(`${dir}/lakefile.toml`);
  if (!hasLake || !hasLakefile) {
    return {
      available: true,
      leanVersion,
      lakeBuild: "no-lakefile",
      note: "recheck: Lean toolchain present but no lakefile - lake build not attempted.",
    };
  }
  const build = run("lake", ["build"], dir, 300000);
  return {
    available: true,
    leanVersion,
    lakeBuild: build.ok ? "pass" : "fail",
    note: build.ok
      ? "recheck: lake build passed."
      : `recheck: lake build FAILED (last output: ${build.out || "no output"}).`,
  };
}
