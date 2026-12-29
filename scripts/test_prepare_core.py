"""Offline tests for staging the exact pinned release inputs."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile


class CoreStagingTest(unittest.TestCase):
    def test_local_release_rejects_stale_core_inputs(self):
        script = Path(__file__).with_name("release-inputs.mjs")
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("sing-box-x86_64-pc-windows-msvc.exe", "xray-aarch64-apple-darwin",
                         "libbox.aar", "libxray.so", "geoip.dat"):
                with self.subTest(name=name):
                    path = Path(tmp) / name
                    path.write_bytes(b"old")
                    result = subprocess.run(["node", str(script), str(path)], capture_output=True, text=True)
                    self.assertEqual(result.returncode == 0, name == "geoip.dat", result.stderr)

    def test_rejected_download_preserves_the_previous_core(self):
        target = "x86_64-pc-windows-msvc"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            output = root / "src-tauri" / "binaries" / f"xray-{target}.exe"
            output.parent.mkdir(parents=True)
            output.write_bytes(b"previous")
            archive = root / "core.zip"
            with zipfile.ZipFile(archive, "w") as data:
                data.writestr("xray.exe", b"new")
            asset = {
                "archiveUrl": archive.as_uri(), "archiveMember": "xray.exe",
                "archiveSha256": "0" * 64,
                "executableSize": 3, "executableSha256": hashlib.sha256(b"new").hexdigest(),
            }
            manifest = root / "scripts" / "xray-core-assets.json"
            manifest.parent.mkdir()
            for expected_status in (False, True):
                manifest.write_text(json.dumps({"version": "fixture", "targets": {target: asset}}))
                result = subprocess.run(
                    [sys.executable, "-B", str(Path(__file__).with_name("prepare-xray-sidecar.py")),
                     "--project-root", str(root), "--target", target, "--archive", str(archive)],
                    capture_output=True, text=True
                )
                self.assertEqual(result.returncode == 0, expected_status, result.stderr)
                self.assertEqual(output.read_bytes(), b"new" if expected_status else b"previous")
                asset["archiveSha256"] = hashlib.sha256(archive.read_bytes()).hexdigest()


if __name__ == "__main__":
    unittest.main()
