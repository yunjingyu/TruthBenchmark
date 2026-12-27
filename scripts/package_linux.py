"""Attach a native Linux or macOS package and its signed feed to a Windows release directory."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main(binary, output):
    version = json.loads((ROOT / 'package.json').read_text('utf-8'))['version']
    for arch in ("arm64", "x64"):
        if binary.name == f"Truth-Benchmark-{version}-macos-{arch}.dmg":
            platform = f"macos-{arch}"
            with binary.open("rb") as disk:
                disk.seek(-512, 2)
                if disk.read(4) != b"koly":
                    raise ValueError("Expected a UDIF disk image")
            break
    else:
        platform = 'linux-x64'
    if platform == "linux-x64" and (binary.read_bytes()[:6] != b'\x7fELF\x02\x01' or binary.read_bytes()[18:20] != b'\x3e\x00'):
        raise ValueError("Expected Linux x86_64 ELF")
    if not (output / f'Truth-Benchmark-{version}-windows-x64-setup.exe').is_file():
        raise ValueError("Build the matching Windows release first")
    repo = json.loads((ROOT / 'release.json').read_text('utf-8'))['github'].removeprefix('https://github.com/')
    asset = dict(bytes=binary.stat().st_size, sha256=digest(binary))
    payload = dict(format=1, repository=repo, platform=platform, version=version, setup=asset, portable=asset)
    exe = output / (f'Truth-Benchmark-{version}-linux-x64' if platform == 'linux-x64' else binary.name)
    feed = output / ('latest-linux.json' if platform == 'linux-x64' else f'latest-{platform}.json')
    if exe.exists() or feed.exists():
        raise ValueError("Release already contains these platform assets")
    with tempfile.TemporaryDirectory() as temp:
        raw = Path(temp) / 'linux-update.json'
        sig = Path(temp) / 'linux-update.sig'
        raw.write_text(json.dumps(payload, sort_keys=True, separators=(',', ':')), encoding='ascii')
        shell = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
        subprocess.run([str(shell), '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy',
                        'Bypass', '-File', str(ROOT / 'scripts/sign-release.ps1'), '-Repo', repo,
                        '-PublicKey', str(ROOT / 'update-key.json'), '-Payload', str(raw), '-Signature', str(sig)],
                       check=True)
        envelope = dict(payload=base64.b64encode(raw.read_bytes()).decode(), signature=sig.read_text('ascii'))
        shutil.copyfile(binary, exe)
        if digest(exe) != asset['sha256']:
            raise ValueError("Native package changed while copying")
        feed.write_text(json.dumps(envelope, separators=(',', ':')), encoding='ascii')
    sums = output / 'SHA256SUMS'
    sums.write_text(''.join(f'{digest(p)}  {p.name}\n' for p in sorted(output.iterdir()) if p != sums),
                    encoding='ascii', newline='\n')


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
