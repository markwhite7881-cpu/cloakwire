#!/usr/bin/env python3
"""Download and verify the pinned Xray or sing-box input for a Tauri target."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tarfile
import tempfile
import zipfile


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_zip_members(archive: zipfile.ZipFile) -> None:
    for info in archive.infolist():
        member = PurePosixPath(info.filename)
        if member.is_absolute() or ".." in member.parts:
            raise RuntimeError(f"unsafe archive member: {info.filename}")


def extract(archive_path: Path, member: str | None, extracted: Path) -> Path:
    if member is None:  # libbox.aar is consumed directly.
        return archive_path
    if tarfile.is_tarfile(archive_path):
        with tarfile.open(archive_path, "r:gz") as archive:
            matches = [item for item in archive if item.name == member]
            if len(matches) != 1 or not matches[0].isfile():
                raise RuntimeError(f"expected exactly one regular {member}")
            with archive.extractfile(matches[0]) as source, extracted.open("wb") as target:
                shutil.copyfileobj(source, target)
    else:
        with zipfile.ZipFile(archive_path) as archive:
            validate_zip_members(archive)
            matches = [item for item in archive.infolist() if item.filename == member]
            if len(matches) != 1 or matches[0].is_dir():
                raise RuntimeError(f"expected exactly one regular {member}")
            with archive.open(matches[0]) as source, extracted.open("wb") as target:
                shutil.copyfileobj(source, target)
    return extracted


def matches(path: Path, asset: dict) -> bool:
    return (path.is_file() and path.stat().st_size == asset["executableSize"]
            and sha256_file(path) == asset["executableSha256"])


def main(engine: str | None = None) -> None:
    parser = argparse.ArgumentParser()
    if engine is None:
        parser.add_argument("--engine", required=True, choices=["xray", "sing-box"])
    parser.add_argument("--target", required=True)
    parser.add_argument("--project-root", type=Path)
    parser.add_argument("--archive", type=Path, help="Check a local archive against the same pins")
    args = parser.parse_args()
    engine = engine or args.engine
    root = (args.project_root or Path(__file__).resolve().parent.parent).resolve()
    manifest_path = root / "scripts" / f"{engine}-core-assets.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    try:
        asset = manifest["targets"][args.target]
    except KeyError as error:
        raise SystemExit(f"unsupported {engine} target: {args.target}") from error

    suffix = ".exe" if args.target.endswith("windows-msvc") else ""
    output = root / "src-tauri" / "binaries" / f"{engine}-{args.target}{suffix}"
    if args.target == "aarch64-linux-android":
        app = root / "src-tauri/gen/android/app"
        output = app / ("libs/libbox.aar" if engine == "sing-box"
                        else "src/main/jniLibs/arm64-v8a/libxray.so")
    output.parent.mkdir(parents=True, exist_ok=True)
    if not args.archive and matches(output, asset):
        print(f"verified existing {output}")
        return

    # Stage on the destination volume. A network or checksum failure must
    # leave the previous working binary untouched.
    with tempfile.TemporaryDirectory(prefix=".core-", dir=output.parent) as temp_dir:
        temp = Path(temp_dir)
        archive_path = args.archive or temp / "download"
        if args.archive is None:
            subprocess.run(["curl.exe" if os.name == "nt" else "curl", "-fsSL",
                            "--proto", "=https", "--retry", "3", "--connect-timeout", "20",
                            "--max-time", "180", "-o", str(archive_path), asset["archiveUrl"]], check=True)
        if sha256_file(archive_path) != asset["archiveSha256"]:
            raise RuntimeError(f"{engine} archive hash mismatch")
        staged = temp / "output"
        payload = extract(archive_path, asset["archiveMember"], staged)
        if payload != staged:
            shutil.copyfile(payload, staged)
        if not matches(staged, asset):
            raise RuntimeError(f"{engine} file integrity mismatch")
        staged.chmod(0o644 if output.suffix == ".aar" else 0o755)
        staged.replace(output)
    print(f"prepared {output} ({manifest['version']})")


if __name__ == "__main__":
    main()
