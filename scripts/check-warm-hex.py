#!/usr/bin/env python3
"""Warm-hex gate for the medtracker cool palette (docs/PLAN.md §7.3).

Scans design token + design-doc files for warm-hue hex colors and fails if any
are found. This guards the known model failure mode where coding agents drift
toward cream (#F4F1EA-ish) backgrounds, terracotta accents, and amber tones.

A hex color is flagged when it is EITHER:
  * a "warm neutral" — low saturation but the red channel meaningfully exceeds
    the blue channel (the cream / beige / paper / tan signature), or
  * a saturated warm hue in the orange / amber / yellow / brown band
    (hue in [16 deg, 72 deg]).

The single intentional exception is the semantic `destructive` red, which is
allowlisted below: it is meaning-carrying state color, not a surface/neutral
tone. Everything else must read cool (blue channel >= red channel) or neutral.

Exit 0 = clean, exit 1 = warm tokens found, exit 2 = usage error.
"""
from __future__ import annotations

import glob
import re
import sys

# Semantic state colors that are permitted to be warm-hued because they carry
# meaning, not surface styling. Keep this list tiny and justified.
ALLOWLIST = {
    "#dc2626",  # state.destructive — semantic red
}

# Pure black / white are neutral and always allowed.
NEUTRAL_EXACT = {"#000000", "#ffffff", "#fff", "#000"}

HEX_RE = re.compile(r"#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b")


def expand(hex_str: str) -> str:
    h = hex_str.lower()
    if len(h) == 4:  # #abc -> #aabbcc
        h = "#" + "".join(c * 2 for c in h[1:])
    return h


def rgb(hex6: str) -> tuple[int, int, int]:
    return int(hex6[1:3], 16), int(hex6[3:5], 16), int(hex6[5:7], 16)


def hue_sat(r: int, g: int, b: int) -> tuple[float, float]:
    rf, gf, bf = r / 255, g / 255, b / 255
    mx, mn = max(rf, gf, bf), min(rf, gf, bf)
    delta = mx - mn
    sat = 0.0 if mx == 0 else delta / mx
    if delta == 0:
        return 0.0, sat
    if mx == rf:
        h = ((gf - bf) / delta) % 6
    elif mx == gf:
        h = (bf - rf) / delta + 2
    else:
        h = (rf - gf) / delta + 4
    return h * 60.0, sat


def is_warm(hex6: str) -> bool:
    if hex6 in NEUTRAL_EXACT or hex6 in ALLOWLIST:
        return False
    r, g, b = rgb(hex6)
    hue, sat = hue_sat(r, g, b)
    # Warm neutral: cream / beige / paper — desaturated but red-over-blue.
    if sat < 0.18 and (r - b) > 8:
        return True
    # Saturated warm band: orange / amber / yellow / brown / terracotta.
    if sat >= 0.18 and 16.0 <= hue <= 72.0:
        return True
    return False


def main(argv: list[str]) -> int:
    patterns = argv[1:]
    if not patterns:
        print("usage: check-warm-hex.py <glob> [<glob> ...]", file=sys.stderr)
        return 2

    files: list[str] = []
    for pat in patterns:
        files.extend(sorted(glob.glob(pat, recursive=True)))
    if not files:
        print("check-warm-hex: no files matched; nothing scanned", file=sys.stderr)
        return 2

    violations: list[str] = []
    scanned = 0
    for path in files:
        try:
            with open(path, "r", encoding="utf-8") as fh:
                lines = fh.readlines()
        except (OSError, UnicodeDecodeError):
            continue
        scanned += 1
        for lineno, line in enumerate(lines, 1):
            for raw in HEX_RE.findall(line):
                hex6 = expand(raw)
                if is_warm(hex6):
                    violations.append(f"{path}:{lineno}: warm hex {raw}")

    if violations:
        print("WARM-HEX GATE: FAIL", file=sys.stderr)
        for v in violations:
            print("  " + v, file=sys.stderr)
        print(
            f"\n{len(violations)} warm-tone hex value(s) found. The palette is "
            "cool-only (docs/PLAN.md §7.3). Remove cream/amber/terracotta tones.",
            file=sys.stderr,
        )
        return 1

    print(f"WARM-HEX GATE: PASS ({scanned} file(s) scanned, 0 warm hex)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
