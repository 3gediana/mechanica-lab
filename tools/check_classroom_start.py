#!/usr/bin/env python3
"""Read-only check of the assets served from the classroom app's working directory."""
import argparse
import json
import re
from pathlib import Path

IMPORTS = {
    "three": "./vendor/three/three.module.js",
    "three/addons/": "./vendor/three/addons/",
    "@dimforge/rapier3d-compat": "./vendor/rapier/rapier.mjs",
}
# The ordinary index.html -> src/workbench.js entry. Not the separate legacy UI.
VENDOR = (
    "vendor/three/three.module.js",
    "vendor/three/three.core.js",
    "vendor/three/addons/controls/OrbitControls.js",
    "vendor/three/addons/controls/TransformControls.js",
    "vendor/three/addons/geometries/RoundedBoxGeometry.js",
    "vendor/rapier/rapier.mjs",
)
LOCAL_FILES = ("index.html", "src/workbench.js", "tools/serve.py")


def errors(root):
    if not root.is_dir():
        return ["app root is not a directory"]
    problems = []
    for relative in LOCAL_FILES + VENDOR:
        candidate = (root / relative).resolve()
        if not candidate.is_relative_to(root):
            problems.append(f"/{relative}: resolves outside app root")
        elif not candidate.is_file():
            problems.append(f"/{relative}: not found under app root")
    if not any(problem.startswith("/index.html:") for problem in problems):
        try:
            html = (root / "index.html").read_text(encoding="utf-8")
            maps = re.findall(r'<script\s+type=["\']importmap["\']\s*>(.*?)</script>', html, re.S)
            if len(maps) != 1 or json.loads(maps[0]).get("imports") != IMPORTS:
                problems.append("/index.html: unexpected classroom import map")
        except (OSError, ValueError, AttributeError):
            problems.append("/index.html: could not read classroom import map")
    return problems


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", nargs="?", type=Path, default=Path(__file__).resolve().parents[1],
                        help="the app directory containing index.html (the server's working directory)")
    root = parser.parse_args(argv).root.resolve()
    problems = errors(root)
    if problems:
        print("BLOCKED: this app root cannot serve the ordinary classroom entry.")
        for problem in problems:
            print("  " + problem)
        print("Use the complete approved isolation copy with its own vendor/ directory; "
              "the historical browser test's sibling asset fallback is not built into serve.py.")
        return 2
    print("STATIC READY: ordinary classroom assets are present inside this app root.")
    print("This did not start a server or check a live model. If approved, use this exact "
          "working directory for: python3 -B tools/serve.py 8721")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
