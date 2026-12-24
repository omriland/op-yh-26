"""Build the fonts embedded in the event report PDF (public/fonts/report/*.ttf).

A PDF needs one complete TTF per weight, while the site ships split WOFF2 files.
Each output joins IBM Plex Sans Hebrew (Hebrew + Latin) and IBM Plex Sans (Cyrillic,
for names typed in Russian) with JetBrains Mono digits, the same pairing as the "Yahpaz Digits" stack on screen. The brand font holds only the
letters of the name. All sources are SIL Open Font License.

Needs: pip install fonttools brotli
Usage: python3 scripts/build-report-fonts.py <plex hebrew> <plex sans> <suez>
The folders are `files/` of @fontsource/ibm-plex-sans-hebrew, @fontsource/ibm-plex-sans
and @fontsource/suez-one.
"""

import sys
from pathlib import Path

from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / "public" / "fonts"
OUTPUT = FONTS / "report"
DIGITS = set(range(0x30, 0x3A))
BRAND_TEXT = "אבן דרך"
WEIGHTS = (400, 500, 600, 700)
LAYOUT_TABLES = ("GSUB", "GPOS", "GDEF", "STAT", "HVAR", "MVAR", "avar", "DSIG")


def keep_characters(font, characters):
    options = Options()
    options.layout_features = []
    options.notdef_outline = True
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=characters)
    subsetter.subset(font)
    for table in LAYOUT_TABLES:
        if table in font:
            del font[table]
    return font


def rename(font, name):
    # The OFL reserves the original names, so a modified font carries its own.
    for record in font["name"].names:
        if record.nameID in (1, 4, 16):
            record.string = name
        if record.nameID == 6:
            record.string = name.replace(" ", "")


def build_weight(weight, plex_hebrew_folder, plex_sans_folder, work_folder):
    digits = TTFont(FONTS / "jetbrains-mono-latin-variable.woff2")
    digits = instantiateVariableFont(digits, {"wght": weight})
    parts = [keep_characters(digits, DIGITS)]
    taken = set(DIGITS)
    for source in (
        plex_hebrew_folder / f"ibm-plex-sans-hebrew-hebrew-{weight}-normal.woff2",
        plex_hebrew_folder / f"ibm-plex-sans-hebrew-latin-{weight}-normal.woff2",
        plex_sans_folder / f"ibm-plex-sans-cyrillic-{weight}-normal.woff2",
    ):
        part = TTFont(source)
        characters = set(part.getBestCmap()) - taken
        taken |= characters
        parts.append(keep_characters(part, characters))
    paths = []
    for index, part in enumerate(parts):
        part.flavor = None
        path = work_folder / f"{weight}-{index}.ttf"
        part.save(path)
        paths.append(str(path))
    # Plex first: line metrics come from the first font.
    merged = Merger().merge([*paths[1:], paths[0]])
    rename(merged, f"Yahpaz Report {weight}")
    merged.save(OUTPUT / f"report-{weight}.ttf")


def build_brand(suez_folder):
    font = TTFont(suez_folder / "suez-one-hebrew-400-normal.woff2")
    keep_characters(font, {ord(letter) for letter in BRAND_TEXT})
    rename(font, "Yahpaz Report Brand")
    font.flavor = None
    font.save(OUTPUT / "report-brand.ttf")


def main():
    import tempfile

    plex_hebrew_folder, plex_sans_folder, suez_folder = map(Path, sys.argv[1:4])
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        for weight in WEIGHTS:
            build_weight(weight, plex_hebrew_folder, plex_sans_folder, Path(folder))
    build_brand(suez_folder)


if __name__ == "__main__":
    main()
