"""CA bundle for the Windows first-run Python process only."""
import hashlib
import os
from pathlib import Path
import sys

# https://curl.se/ca/cacert-2026-12-03.pem (Mozilla, MPL 2.0)
BUNDLE_SHA256 = "e356a5219f234da64b8589947e3a6f1ed9fc0906358c8d354d804bf3c0ff2f12"


def verified_bundle(directory: Path) -> Path:
    bundle = directory / "cacert.pem"
    if not bundle.is_file() or hashlib.sha256(bundle.read_bytes()).hexdigest() != BUNDLE_SHA256:
        raise RuntimeError("Missing or damaged setup CA bundle. Reinstall Truth Benchmark.")
    return bundle


def configure_downloads():
    # CPython still imports Windows roots. Respect explicit OpenSSL trust settings.
    if sys.platform == "win32" and not {"SSL_CERT_FILE", "SSL_CERT_DIR"}.intersection(os.environ):
        os.environ["SSL_CERT_FILE"] = str(verified_bundle(Path(__file__).resolve().parent))
