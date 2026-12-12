#!/usr/bin/env python3
"""Build the self-contained 3D prototype: inline Three.js into source.html -> index.html.

source.html loads the engine from the CDN (needs internet, good for editing).
index.html has the engine baked in (~640 KB) so it works offline from Files/Spck.

Usage: python3 build.py
"""
import pathlib
import urllib.request

HERE = pathlib.Path(__file__).parent
CDN = "https://cdnjs.cloudflare.com/ajax/libs/three.js/0.149.0/three.min.js"
MARKER = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/0.149.0/three.min.js"></script>'


def engine_js() -> str:
    local = HERE / "three.min.js"
    if local.exists():
        return local.read_text(encoding="utf-8")
    print(f"Downloading pinned engine: {CDN}")
    with urllib.request.urlopen(CDN, timeout=30) as r:
        return r.read().decode("utf-8")


def main() -> None:
    src = (HERE / "source.html").read_text(encoding="utf-8")
    assert MARKER in src, "marker missing from source.html"
    js = engine_js().replace("</script", "<\\/script")
    out = src.replace(MARKER, f"<script>\n{js}\n</script>")
    dest = HERE / "index.html"
    dest.write_text(out, encoding="utf-8")
    print(f"Wrote {dest} ({dest.stat().st_size/1024:.0f} KB)")


if __name__ == "__main__":
    main()
