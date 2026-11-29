# native-decide-proof

Synthetic fixture. Expected verdict: NEEDS-REVIEW (P2 fails).

- The proof uses `native_decide` without disclosing it in claim.json.
  Native evaluation runs compiled code outside the kernel, so this is a
  trust assumption the reader cannot see. P2 is MEDIUM, so the verdict
  is NEEDS-REVIEW, not NOT-CHECKED.
