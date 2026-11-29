import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Claim, ProofcheckConfig } from "./types.js";

export function defaultConfig(): ProofcheckConfig {
  return {
    allowedAxioms: [],
    disclosedNativeDecide: false,
    ignorePaths: [".lake"],
  };
}

export function scaffoldConfig(): ProofcheckConfig {
  return defaultConfig();
}

export function scaffoldClaim(): Claim {
  return {
    theorem: "my_theorem",
    statement: "theorem my_theorem : 2 + 2 = 4",
    leanVersion: "leanprover/lean4:v4.33.1",
    allowedAxioms: [],
    disclosedNativeDecide: false,
    source:
      "REPLACE-ME: link to the paper or announcement stating this theorem",
  };
}

export function loadConfig(path: string | null): ProofcheckConfig {
  if (!path) return defaultConfig();
  if (!existsSync(path)) {
    throw new Error(`config not found: ${path}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(
      `config is not valid JSON: ${path} (${(e as Error).message})`,
      {
        cause: e,
      },
    );
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`config must be a JSON object: ${path}`);
  }
  const cfg = raw as ProofcheckConfig;
  return {
    allowedAxioms: Array.isArray(cfg.allowedAxioms) ? cfg.allowedAxioms : [],
    disclosedNativeDecide: cfg.disclosedNativeDecide === true,
    ignorePaths: Array.isArray(cfg.ignorePaths) ? cfg.ignorePaths : [".lake"],
  };
}

export function loadClaimFile(path: string): Claim {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(
      `claim.json is not valid JSON: ${path} (${(e as Error).message})`,
      {
        cause: e,
      },
    );
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`claim.json must be a JSON object: ${path}`);
  }
  const c = raw as Partial<Claim>;
  if (typeof c.theorem !== "string" || c.theorem.trim() === "") {
    throw new Error(`claim.json is missing required field "theorem": ${path}`);
  }
  if (typeof c.statement !== "string" || c.statement.trim() === "") {
    throw new Error(
      `claim.json is missing required field "statement": ${path}`,
    );
  }
  return {
    theorem: c.theorem,
    statement: c.statement,
    leanVersion: typeof c.leanVersion === "string" ? c.leanVersion : undefined,
    mathlibVersion:
      typeof c.mathlibVersion === "string" ? c.mathlibVersion : undefined,
    allowedAxioms: Array.isArray(c.allowedAxioms) ? c.allowedAxioms : [],
    disclosedNativeDecide: c.disclosedNativeDecide === true,
    source: typeof c.source === "string" ? c.source : undefined,
  };
}

export function writeScaffolds(dir: string): { config: string; claim: string } {
  const configPath = join(dir, "proofcheck.config.json");
  const claimPath = join(dir, "claim.json");
  if (existsSync(configPath)) {
    throw new Error(
      `proofcheck.config.json already exists in ${dir} - refusing to overwrite`,
    );
  }
  if (existsSync(claimPath)) {
    throw new Error(
      `claim.json already exists in ${dir} - refusing to overwrite`,
    );
  }
  writeFileSync(
    configPath,
    JSON.stringify(scaffoldConfig(), null, 2) + "\n",
    "utf8",
  );
  writeFileSync(
    claimPath,
    JSON.stringify(scaffoldClaim(), null, 2) + "\n",
    "utf8",
  );
  return { config: configPath, claim: claimPath };
}
