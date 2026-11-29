#!/usr/bin/env bash
# Capture the demo transcript from the REAL CLI (no hand-edited output).
# Runs from inside a scratch dir with relative paths, so the transcript
# never contains the builder's absolute paths. Fixtures are local files.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRATCH=/tmp/proofcheck-demo
BIN="$SCRATCH/bin"
rm -rf "$SCRATCH"
mkdir -p "$BIN" "$ROOT/demo"
ln -sf "$ROOT/dist/cli.js" "$BIN/proofcheck"
chmod +x "$ROOT/dist/cli.js"
export PATH="$BIN:$PATH"

OUT="$ROOT/demo/transcript.txt"
cd "$ROOT"
{
  echo "# proofcheck demo - real CLI output"
  echo "# (fixtures are synthetic Lean artifacts in examples/;"
  echo "#  clean-proof is VERIFIED, sorry-proof hides a sorry in a"
  echo "#  dependency file, statement-mismatch proves an instance"
  echo "#  while the claim announces a general statement.)"
  echo ""
  echo "$ proofcheck init demo-proof"
  (cd "$SCRATCH" && proofcheck init demo-proof)
  echo ""
  echo "$ proofcheck audit examples/clean-proof"
  proofcheck audit examples/clean-proof || echo "exit: $?"
  echo ""
  echo "$ proofcheck audit examples/sorry-proof"
  proofcheck audit examples/sorry-proof || echo "exit: $?"
  echo ""
  echo "$ proofcheck audit examples/statement-mismatch"
  proofcheck audit examples/statement-mismatch || echo "exit: $?"
  echo ""
  echo "$ proofcheck explain P3"
  proofcheck explain P3 || echo "exit: $?"
} > "$OUT" 2>&1

echo "transcript written: $OUT ($(wc -l < "$OUT") lines)"
