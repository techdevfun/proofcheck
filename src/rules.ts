import type { RuleId, Severity } from "./types.js";

export interface RuleInfo {
  id: RuleId;
  name: string;
  severity: Severity;
  short: string;
  why: string;
  anchors: string[];
}

export const RULES: RuleInfo[] = [
  {
    id: "P1",
    name: "NO-SORRY",
    severity: "HIGH",
    short: "No sorry / admit / sorryAx anywhere in the artifact.",
    why:
      "Lean only warns on sorry, so a file can build green while a proof " +
      "has a hole. A sorry in a dependency is just as fatal as one in the " +
      "main file: the blue check-mark does not reveal it.",
    anchors: [
      "Lean manual, Validating a Lean Proof (lean-lang.org, read 2026-11-29): " +
        "the blue check-mark still shows when a dependency uses sorry; " +
        "only #print axioms reveals sorryAx.",
      "Bernstein, False computer-checked proofs, version 20261125 " +
        "(cr.yp.to): checkers have reported soundness bugs; a gap " +
        "hidden by sorry is the cheapest way to fake a proof.",
    ],
  },
  {
    id: "P2",
    name: "NO-NATIVE-DECIDE",
    severity: "MEDIUM",
    short:
      "No native_decide / Lean.trustCompiler / @[implemented_by] unless disclosed.",
    why:
      "Native evaluation runs compiled code outside the kernel. Since Lean " +
      "4.29 each native computation carries its own axiom, so an undisclosed " +
      "native_decide hides a trust assumption the reader cannot see.",
    anchors: [
      "Lean manual, Validating a Lean Proof (lean-lang.org, read 2026-11-29): " +
        "Lean.trustCompiler is native evaluation, outside the kernel.",
      "Bernstein, False computer-checked proofs, version 20261125: " +
        "minimize the trusted computing base; every native step widens it.",
    ],
  },
  {
    id: "P3",
    name: "AXIOM-INVENTORY",
    severity: "HIGH",
    short: "The axiom set of the main theorem is only the 3 standard axioms.",
    why:
      "A proof that rests on an unknown axiom proves nothing. The standard " +
      "set is propext, Classical.choice, Quot.sound. Anything else - " +
      "sorryAx, a custom axiom, a native axiom - must be listed and read.",
    anchors: [
      "Lean manual, Validating a Lean Proof (lean-lang.org, read 2026-11-29): " +
        "#print axioms shows the real axiom set; the standard axioms are " +
        "propext, Classical.choice, Quot.sound.",
      "andrew.ooo, How to Verify an AI-Generated Math Proof With Lean 4: " +
        "fact 3 of the 3-fact check is no axiom outside the standard set.",
    ],
  },
  {
    id: "P4",
    name: "STATEMENT-MATCHES-CLAIM",
    severity: "HIGH",
    short: "The theorem statement in the file matches claim.json.",
    why:
      "A proof can be correct and still prove a weaker statement than the " +
      "one announced, under the same name. Only a human reading both sides " +
      "can confirm the statement captures the intended mathematics.",
    anchors: [
      "de Moura, quoted in Hansen (blainehansen.me, read 2026-11-28): " +
        '"Proof assistants guarantee that proofs are correct, but ' +
        "correctness alone is not enough. Someone has to read the theorem " +
        'statements and confirm they capture the intended mathematics."',
      "andrew.ooo, How to Verify an AI-Generated Math Proof With Lean 4: " +
        "fact 2 of the 3-fact check is that the statement matches the paper; " +
        "keep the statement in a separate file and compare it.",
    ],
  },
  {
    id: "P5",
    name: "TOOLCHAIN-PINNED",
    severity: "MEDIUM",
    short:
      "lean-toolchain is present and matches the claim; Mathlib version is recorded.",
    why:
      "A proof that builds today can fail on the next Lean release. Without " +
      "a pinned toolchain and Mathlib revision, the artifact is not " +
      "reproducible, and a later rebuild may silently check something else.",
    anchors: [
      "andrew.ooo, How to Verify an AI-Generated Math Proof With Lean 4: " +
        "fact 1 of the 3-fact check is a clean build with a pinned toolchain.",
      "Lean manual, Validating a Lean Proof (lean-lang.org, read 2026-11-29): " +
        "reproduce the build with the pinned toolchain before trusting it.",
    ],
  },
  {
    id: "P6",
    name: "CHECKER-VERSION-KNOWN-BUGS",
    severity: "MEDIUM",
    short:
      "Warn-only: reported soundness bugs for this Lean version (Bernstein snapshot).",
    why:
      "Checkers have bugs too: 23 reported soundness bugs for Lean 3/4, 111 " +
      "for Coq/Rocq (Bernstein, version 20261125). A reported bug is not " +
      "proof that this artifact is affected, so this rule warns and never fails.",
    anchors: [
      "Bernstein, False computer-checked proofs, version 20261125 " +
        "(cr.yp.to/proofs/falseccp.html, re-read 2026-11-29): Lean 3/4 " +
        "23 reported bugs; counts are reported bugs, not total bugs; bugs " +
        "can be shared between checkers.",
      "Bernstein advice: run a proof through several checkers, each in its " +
        "own environment. proofcheck v0.1.0 does not do multi-checker yet.",
    ],
  },
  {
    id: "P7",
    name: "NO-CUSTOM-AXIOM-DECL",
    severity: "MEDIUM",
    short: "No self-declared axiom in the artifact unless allowlisted.",
    why:
      "Declaring your own axiom makes a proof vacuous: with a false axiom " +
      "you can prove anything. A project with a legitimate custom axiom " +
      "discloses it in claim.json instead of hiding it in a file.",
    anchors: [
      "Lean manual, Validating a Lean Proof (lean-lang.org, read 2026-11-29): " +
        "check that no unsound axioms have been declared and used.",
      "de Moura (see P4): the human contract is to read what the proof " +
        "actually assumes, not what its headline claims.",
    ],
  },
];

export function findRule(id: string): RuleInfo | undefined {
  const upper = id.toUpperCase();
  return RULES.find((r) => r.id === upper || r.name === upper);
}
