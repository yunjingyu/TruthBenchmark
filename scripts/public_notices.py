"""Collect published license files for a fresh public staging tree only."""
import json
import sys
import hashlib
import platform
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def notices(package: Path):
    for f in sorted(package.iterdir()):
        if f.name.upper().startswith(("LICENSE", "LICENCE", "COPYING", "NOTICE", "COPYRIGHT")):
            if f.is_file() and not f.is_symlink():
                yield f
            elif f.is_dir() and not f.is_symlink():
                yield from (p for p in sorted(f.rglob("*")) if p.is_file() and p.resolve().is_relative_to(f))


def main():
    linux = sys.argv[1:] == ["--linux"]
    macos = sys.argv[1:] == ["--macos"]
    if linux or macos:
        root = ROOT / ("dist-linux" if linux else "resources")
        sections = [(ROOT / name).read_text(encoding="utf-8") for name in ("LICENSE", "NOTICE.txt")]
        if macos:
            macos_sections(root, sections)
    else:
        root, sections = windows_sections()
    collect(root, sections, linux, macos)


def macos_sections(root, sections):
    prefix = root / "python"
    if sys.platform != "darwin" or Path(sys.prefix).resolve() != prefix:
        raise RuntimeError("Generate macOS notices with the bundled Python interpreter")
    stdlib = prefix / "lib/python3.13"
    site = stdlib / "site-packages"
    assets = ROOT / "src-tauri/icons"
    entries = [
        ("GitHub CLI 2.108.0 · https://github.com/cli/cli/releases/tag/v2.108.0", assets / "gh-LICENSE.txt"),
        ("Mozilla public CA certificates (MPL 2.0) · resources/scripts/cacert.pem\n"
         "https://curl.se/ca/cacert-2026-12-03.pem", ROOT / "scripts/upstream-notices/mozilla-mpl-2.0.txt"),
        ("CPython WASI 3.13.17 · https://github.com/brettcannon/cpython-wasi-build", root / "grader/wasi/LICENSE"),
        ("NLTK punkt_tab · https://github.com/nltk/nltk_data", root / "grader/nltk_data/tokenizers/punkt_tab/README"),
    ]
    python_notices = [*notices(prefix), *notices(stdlib)]
    if not python_notices:
        raise RuntimeError("Missing standalone CPython license")
    entries.extend((f"CPython {platform.python_version()} · {path.relative_to(prefix)}", path)
                   for path in python_notices)
    for dist in sorted(site.glob("*.dist-info")):
        entries.extend((f"Python · {dist.stem} · {path.relative_to(dist)}", path) for path in notices(dist))
    for title, path in entries:
        body = path.read_text(encoding="utf-8-sig", errors="replace").strip()
        if not body:
            raise RuntimeError(f"Empty notice: {path.name}")
        sections.append("\n\n" + "=" * 72 + "\n" + title + "\n" + body)


def windows_sections():
    root = ROOT / "resources"
    conf = json.loads((ROOT / "src-tauri/tauri.conf.json").read_text(encoding="utf-8-sig"))
    if conf["identifier"] != "io.bairedon.truthbench.public":
        raise RuntimeError("This helper is only for the public staging tree.")
    approved = json.loads((ROOT / "resource-manifest.json").read_text(encoding="utf-8"))
    files = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
             for p in root.rglob("*") if p.is_file() and p != root / "THIRD-PARTY-NOTICES.txt"}
    if not approved or files != approved or any(not k.startswith("bootstrap/") for k in files):
        raise RuntimeError("Unexpected files in the public resource tree.")
    sections = [(ROOT / "LICENSE").read_text(encoding="utf-8"), "Truth Benchmark Public\nThird-party notices for dependencies in the Windows build graph.",
                "CPython 3.13.17 Windows embeddable package. Only the isolated Python search path was configured.",
                (root / "bootstrap/LICENSE.txt").read_text(encoding="utf-8")]
    sections.append((ROOT / "NOTICE.txt").read_text(encoding="utf-8"))
    return root, sections


def collect(root, sections, linux, macos):
    missing = []

    def include_notice(title, source):
        notice = source.read_text(encoding="utf-8-sig").strip() if source.is_file() else ""
        if notice:
            sections.append(notice)
        else:
            missing.append(f"{title}\nExpected {source.name}")

    upstream = ROOT / "scripts" / "upstream-notices"
    for title, filename in () if linux or macos else (
        ("Mozilla public CA certificates (MPL 2.0), converted to PEM by curl.\n"
         "Unmodified source: https://curl.se/ca/cacert-2026-12-03.pem\n"
         "Included as resources/bootstrap/cacert.pem.", "mozilla-mpl-2.0.txt"),
        ("NSIS 3.13 including its LZMA module\n"
         "Source code: https://sourceforge.net/projects/nsis/files/NSIS%203/3.13/", "nsis-3.13.txt"),
        ("NSIS 3.13 Modern UI 2", "nsis-modern-ui-3.13.txt"),
        ("nsis_tauri_utils 0.6.1  MIT", "nsis_tauri_utils-0.6.1.txt"),
    ):
        sections.append("\n\n" + "=" * 72 + "\n" + title)
        include_notice(title, upstream / filename)

    def add(title, directory):
        sections.append("\n\n" + "=" * 72 + "\n" + title)
        paths = [p for p in notices(directory) if p.stat().st_size]
        if not paths:
            key = directory.name
            # These three crates share a workspace license; use the matching release.
            if key == "webview2-com-sys-0.39.1":
                key = "webview2-com-0.39.1"
            # The locked releases share the objc2 workspace MIT grant. The
            # individual crate archives omit the repository license file.
            if macos and key in {
                "block2-0.6.2", "dispatch2-0.3.1", "objc2-0.6.5",
                "objc2-encode-4.1.0", "objc2-exception-helper-0.1.1",
                "objc2-app-kit-0.3.2", "objc2-core-foundation-0.3.2",
                "objc2-core-graphics-0.3.2", "objc2-foundation-0.3.2",
                "objc2-io-surface-0.3.2", "objc2-quartz-core-0.3.2",
                "objc2-web-kit-0.3.2",
            }:
                key = "objc2-MIT"
            include_notice(title, upstream / (key + ".txt"))
        for path in paths:
            sections.append(path.relative_to(directory).as_posix() + "\n" +
                            path.read_text(encoding="utf-8-sig", errors="replace").strip())

    app = json.loads((ROOT / "package.json").read_text(encoding="utf-8-sig"))
    for name in sorted(app["dependencies"]):
        folder = ROOT / "node_modules" / name
        info = json.loads((folder / "package.json").read_text(encoding="utf-8-sig"))
        add(f"{name} {info['version']}  {info.get('license', '')}\nhttps://www.npmjs.com/package/{name}", folder)
    target = "x86_64-unknown-linux-gnu" if linux else "x86_64-pc-windows-msvc"
    if macos:
        target = {"arm64": "aarch64", "x86_64": "x86_64"}[platform.machine()] + "-apple-darwin"
    metadata = json.loads(subprocess.check_output([
        "cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", target
    ], cwd=ROOT / ("linux" if linux else "src-tauri")))
    for pkg in metadata["packages"]:
        if pkg["source"]:
            name, version = pkg["name"], pkg["version"]
            license_id = pkg["license"] or ""
            title = f"{name} {version}  {license_id}\nhttps://crates.io/crates/{name}/{version}"
            if "MPL-2.0" in license_id:
                title += ("\nThe source code of this component is available under the Mozilla Public "
                          "License 2.0. Download the source archive for this version at\n"
                          f"https://crates.io/api/v1/crates/{name}/{version}/download")
            add(title, Path(pkg["manifest_path"]).parent)
    if missing:
        report = "\n\n".join(missing)
        (ROOT / "notice-review.txt").write_text(report, encoding="utf-8")
        raise RuntimeError(f"Missing third-party notices ({len(missing)}). See notice-review.txt.\n{report}")
    (root / "THIRD-PARTY-NOTICES.txt").write_text("\n\n".join(sections), encoding="utf-8")


if __name__ == "__main__":
    main()