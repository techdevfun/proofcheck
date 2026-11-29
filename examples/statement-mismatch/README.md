# statement-mismatch

Synthetic fixture. Expected verdict: NOT-CHECKED (P4 fails).

- The file proves only the instance `2 + 2 = 4`, under the theorem name
  `two_plus_two`. The claim file announces a general statement for the
  same name. The proof is correct; the statement is not the one claimed.
  P4 fails, and a human must read both sides.
