# custom-axiom-proof

Synthetic fixture. Expected verdict: NOT-CHECKED (P3, P7 fail).

- The artifact declares its own axiom `magic_eq : 2 + 2 = 5` and uses it.
  The axiom is false on purpose: with a false axiom you can prove
  anything, which is why an undisclosed custom axiom fails the audit.
  P7 fails on the declaration; P3 fails because the axiom is actually used.
  A declared-but-unused custom axiom would fail P7 only (NEEDS-REVIEW).
