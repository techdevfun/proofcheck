import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export interface LeanFile {
  path: string;
  rel: string;
  lines: string[];
  codeLines: string[];
}

export interface Hit {
  file: string;
  line: number;
  text: string;
}

const DEFAULT_IGNORE = new Set([".lake", ".git", "node_modules", "dist"]);
// lakefile.lean is build configuration, not proof code: scanning it as a
// proof file false-positives on package names (e.g. a package called
// native_decide_proof trips P2). P5 still reads it for the Mathlib revision.
const PROOF_EXCLUDE_FILES = new Set(["lakefile.lean"]);

/** Strip Lean line comments (--) and block comments (/- -/) but keep line numbers. */
export function stripComments(text: string): string {
  const lines = text.split("\n");
  let inBlock = false;
  return lines
    .map((line) => {
      let out = "";
      let i = 0;
      while (i < line.length) {
        if (inBlock) {
          const end = line.indexOf("-/", i);
          if (end === -1) {
            i = line.length;
          } else {
            inBlock = false;
            i = end + 2;
          }
          continue;
        }
        if (line.startsWith("/-", i)) {
          inBlock = true;
          i += 2;
          continue;
        }
        if (line.startsWith("--", i)) {
          break;
        }
        out += line[i];
        i += 1;
      }
      return out;
    })
    .join("\n");
}

export function collectLeanFiles(
  dir: string,
  ignorePaths: string[] = [],
): LeanFile[] {
  const ignore = new Set([...DEFAULT_IGNORE, ...ignorePaths]);
  const out: LeanFile[] = [];
  function walk(d: string): void {
    let entries: string[];
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const entry of entries.sort()) {
      if (ignore.has(entry)) continue;
      const full = join(d, entry);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(full);
      else if (
        st.isFile() &&
        entry.endsWith(".lean") &&
        !PROOF_EXCLUDE_FILES.has(entry)
      ) {
        const text = readFileSync(full, "utf8");
        out.push({
          path: full,
          rel: relative(dir, full),
          lines: text.split("\n"),
          codeLines: stripComments(text).split("\n"),
        });
      }
    }
  }
  walk(dir);
  return out;
}

/** Find a regex (with the global flag) in code lines; returns file:line hits. */
export function findHits(files: LeanFile[], re: RegExp): Hit[] {
  const hits: Hit[] = [];
  const global = new RegExp(
    re.source,
    re.flags.includes("g") ? re.flags : re.flags + "g",
  );
  for (const f of files) {
    f.codeLines.forEach((line, i) => {
      global.lastIndex = 0;
      if (global.test(line)) {
        hits.push({
          file: f.rel,
          line: i + 1,
          text: line.trim().slice(0, 120),
        });
      }
    });
  }
  return hits;
}

export const SORRY_RE = /\bsorry\b|\badmit\b|sorryAx/;
export const NATIVE_RE =
  /\bnative_decide\b|Lean\.trustCompiler|@\[implemented_by/;
export const AXIOM_DECL_RE = /^\s*axiom\s+([A-Za-z_][A-Za-z0-9_.]*)/;

export interface AxiomDecl {
  name: string;
  file: string;
  line: number;
}

export function extractAxiomDecls(files: LeanFile[]): AxiomDecl[] {
  const out: AxiomDecl[] = [];
  for (const f of files) {
    f.codeLines.forEach((line, i) => {
      const m = AXIOM_DECL_RE.exec(line);
      if (m) out.push({ name: m[1], file: f.rel, line: i + 1 });
    });
  }
  return out;
}

export interface TheoremStmt {
  name: string;
  statement: string;
  file: string;
  line: number;
}

/** Extract `theorem <name> : <statement>` up to `:=` (signature may span lines). */
export function extractTheorems(files: LeanFile[]): TheoremStmt[] {
  const out: TheoremStmt[] = [];
  for (const f of files) {
    const code = f.codeLines.join("\n");
    const re = /\btheorem\s+([A-Za-z_][A-Za-z0-9_.]*)\s*:\s*([\s\S]*?)\s*:=/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(code)) !== null) {
      const before = code.slice(0, m.index);
      const line = before.split("\n").length;
      out.push({
        name: m[1],
        statement: `theorem ${m[1]} : ${m[2]}`,
        file: f.rel,
        line,
      });
    }
  }
  return out;
}

/** Collapse whitespace for statement comparison. */
export function normalizeStatement(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function readTextFile(dir: string, name: string): string | null {
  const p = join(dir, name);
  if (!existsSync(p)) return null;
  try {
    return readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

/** Parse lean-toolchain: first non-empty line, e.g. leanprover/lean4:v4.33.1 */
export function parseToolchain(text: string | null): string | null {
  if (!text) return null;
  const line = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return line ?? null;
}
