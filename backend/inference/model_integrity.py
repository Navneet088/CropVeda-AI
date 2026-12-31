"""Verify model artifacts against the repository SHA-256 manifest before loading.

The manifest is read once and every file is matched by its resolved path so a
swapped or truncated weights file fails loudly instead of being deserialised.
"""

from __future__ import annotations

import hashlib
import hmac
from functools import lru_cache
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
MANIFEST_PATH = PROJECT_ROOT / "models" / "checksums.sha256"


@lru_cache(maxsize=1)
def _manifest() -> dict[str, str]:
    if not MANIFEST_PATH.is_file():
        raise RuntimeError("Model checksum manifest is missing.")
    entries: dict[str, str] = {}
    for raw_line in MANIFEST_PATH.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        expected, _, relative_path = line.partition(" ")
        relative_path = relative_path.strip()
        if len(expected) != 64 or not relative_path:
            raise RuntimeError("Model checksum manifest is malformed.")
        entries[relative_path] = expected.lower()
    if not entries:
        raise RuntimeError("Model checksum manifest is empty.")
    return entries


def verify_model_file(path: str | Path) -> Path:
    """Check the SHA-256 digest of a model artifact and return its resolved path."""
    resolved = Path(path).resolve()
    try:
        relative = resolved.relative_to(PROJECT_ROOT).as_posix()
    except ValueError as error:
        raise RuntimeError("Model artifact is outside the project directory.") from error
    expected = _manifest().get(relative)
    if not expected:
        raise RuntimeError(f"No checksum is recorded for {relative}.")
    if not resolved.is_file():
        raise RuntimeError(f"Model artifact is missing: {relative}.")
    digest = hashlib.sha256()
    with resolved.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    if not hmac.compare_digest(digest.hexdigest(), expected):
        raise RuntimeError(f"Checksum mismatch for {relative}; refusing to load it.")
    return resolved
