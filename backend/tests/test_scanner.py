from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.analysis.scanner import (
    InvalidRepositoryPathError,
    RepositoryAccessError,
    RepositoryNotFoundError,
    ScanConfig,
    scan_repository,
)
from app.main import app

client = TestClient(app)


def _write(path: Path, content: str = "") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def test_scan_multiple_python_files_and_line_counts(tmp_path: Path) -> None:
    _write(tmp_path / "empty.py", "")
    _write(tmp_path / "single.py", "x = 1")
    _write(tmp_path / "multi.py", "def add(a, b):\n    return a + b\n\nresult = add(1, 2)\n")
    _write(tmp_path / "README.md", "# Not Python\n")

    result = scan_repository(str(tmp_path))

    assert result.summary.total_files == 3
    assert result.summary.total_packages == 0
    assert result.summary.total_lines == 5  # 0 + 1 + 4
    assert result.summary.total_size_bytes == sum(f.size_bytes for f in result.files)

    by_path = {f.relative_path: f for f in result.files}
    assert set(by_path.keys()) == {"empty.py", "single.py", "multi.py"}

    assert by_path["empty.py"].line_count == 0
    assert by_path["empty.py"].size_bytes == 0
    assert by_path["empty.py"].module_name == "empty"
    assert by_path["empty.py"].package is None

    assert by_path["single.py"].line_count == 1
    assert by_path["single.py"].module_name == "single"

    assert by_path["multi.py"].line_count == 4
    assert by_path["multi.py"].module_name == "multi"


def test_scan_nested_packages_and_modules(tmp_path: Path) -> None:
    # src-style layout where 'src' is not a package, but 'core' and 'core.utils' are.
    _write(tmp_path / "src" / "core" / "__init__.py", "")
    _write(tmp_path / "src" / "core" / "engine.py", "class Engine:\n    pass\n")
    _write(tmp_path / "src" / "core" / "utils" / "__init__.py", "from .helpers import fmt\n")
    _write(tmp_path / "src" / "core" / "utils" / "helpers.py", "def fmt(v):\n    return str(v)\n")
    _write(tmp_path / "scripts" / "cli.py", "print('ok')\n")

    result = scan_repository(str(tmp_path))

    assert result.summary.total_files == 5
    assert result.summary.total_packages == 2
    assert result.summary.packages == ["core", "core.utils"]

    by_path = {f.relative_path: f for f in result.files}

    assert by_path["src/core/__init__.py"].package == "core"
    assert by_path["src/core/__init__.py"].module_name == "core"
    assert by_path["src/core/__init__.py"].is_package_init is True

    assert by_path["src/core/engine.py"].package == "core"
    assert by_path["src/core/engine.py"].module_name == "core.engine"
    assert by_path["src/core/engine.py"].is_package_init is False

    assert by_path["src/core/utils/__init__.py"].package == "core.utils"
    assert by_path["src/core/utils/__init__.py"].module_name == "core.utils"
    assert by_path["src/core/utils/__init__.py"].is_package_init is True

    assert by_path["src/core/utils/helpers.py"].package == "core.utils"
    assert by_path["src/core/utils/helpers.py"].module_name == "core.utils.helpers"

    assert by_path["scripts/cli.py"].package is None
    assert by_path["scripts/cli.py"].module_name == "scripts.cli"


def test_scan_excludes_irrelevant_directories_and_compiled_files(tmp_path: Path) -> None:
    _write(tmp_path / "app" / "__init__.py", "")
    _write(tmp_path / "app" / "main.py", "print('hello')\n")

    # Excluded standard directories
    for excluded_dir in [
        ".git",
        ".venv",
        "venv",
        "env",
        "node_modules",
        "__pycache__",
        ".pytest_cache",
        "dist",
        "build",
        "mypkg.egg-info",
    ]:
        _write(tmp_path / excluded_dir / "ignored.py", "x = 1\n")

    # Excluded compiled/generated files
    (tmp_path / "app" / "main.pyc").write_bytes(b"\x00\x01")
    (tmp_path / "app" / "main.pyo").write_bytes(b"\x00\x01")
    (tmp_path / "app" / "ext.pyd").write_bytes(b"\x00\x01")

    # Custom excluded directory
    _write(tmp_path / "generated" / "auto.py", "y = 2\n")

    config = ScanConfig().with_extra_excluded_dirs(["generated"])
    result = scan_repository(str(tmp_path), config=config)

    discovered = [f.relative_path for f in result.files]
    assert discovered == ["app/__init__.py", "app/main.py"]
    assert result.summary.total_files == 2
    assert result.summary.packages == ["app"]


def test_scan_empty_repository(tmp_path: Path) -> None:
    result = scan_repository(str(tmp_path))

    assert result.summary.total_files == 0
    assert result.summary.total_packages == 0
    assert result.summary.total_lines == 0
    assert result.summary.total_size_bytes == 0
    assert result.summary.packages == []
    assert result.files == []


def test_scan_invalid_paths_raise_expected_errors(tmp_path: Path) -> None:
    with pytest.raises(InvalidRepositoryPathError):
        scan_repository("")

    with pytest.raises(InvalidRepositoryPathError):
        scan_repository("   ")

    with pytest.raises(InvalidRepositoryPathError):
        scan_repository("bad\x00path")

    missing = tmp_path / "does_not_exist"
    with pytest.raises(RepositoryNotFoundError):
        scan_repository(str(missing))

    file_target = _write(tmp_path / "not_a_dir.py", "x = 1\n")
    with pytest.raises(InvalidRepositoryPathError):
        scan_repository(str(file_target))


def test_safe_path_handling_skips_entries_outside_root(tmp_path: Path) -> None:
    repo_root = tmp_path / "repo"
    outside_dir = tmp_path / "outside"
    _write(repo_root / "inside.py", "a = 1\n")
    outside_file = _write(outside_dir / "secret.py", "secret = True\n")

    # Simulate an escape check where a discovered file resolves outside the repo root.
    real_is_within_root = None

    from app.analysis import scanner as scanner_module

    real_is_within_root = scanner_module._is_within_root

    def fake_within_root(target: Path, root: Path) -> bool:
        if target.name == "escape.py":
            return False
        return real_is_within_root(target, root)

    _write(repo_root / "escape.py", "escaped = True\n")

    with patch.object(scanner_module, "_is_within_root", side_effect=fake_within_root):
        result = scan_repository(str(repo_root))

    assert [f.relative_path for f in result.files] == ["inside.py"]
    assert any("escape.py" in warning for warning in result.summary.warnings)
    assert outside_file.exists()


def test_safe_path_handling_inaccessible_root(tmp_path: Path) -> None:
    with patch("os.scandir", side_effect=PermissionError("Access denied")):
        with pytest.raises(RepositoryAccessError):
            scan_repository(str(tmp_path))


def test_scan_endpoint_success_and_error_responses(tmp_path: Path) -> None:
    _write(tmp_path / "pkg" / "__init__.py", "")
    _write(tmp_path / "pkg" / "service.py", "def run():\n    return True\n")

    response = client.post("/api/repositories/scan", json={"path": str(tmp_path)})
    assert response.status_code == 200
    body = response.json()
    assert body["summary"]["total_files"] == 2
    assert body["summary"]["total_packages"] == 1
    assert body["summary"]["packages"] == ["pkg"]
    assert [item["relative_path"] for item in body["files"]] == [
        "pkg/__init__.py",
        "pkg/service.py",
    ]

    # Empty path -> 400
    bad_resp = client.post("/api/repositories/scan", json={"path": "   "})
    assert bad_resp.status_code == 400
    assert "detail" in bad_resp.json()

    # Missing directory -> 404
    missing_resp = client.post(
        "/api/repositories/scan", json={"path": str(tmp_path / "missing_repo")}
    )
    assert missing_resp.status_code == 404
    assert "detail" in missing_resp.json()


def test_scan_skips_oversized_files_with_warning(tmp_path: Path) -> None:
    _write(tmp_path / "small.py", "x = 1\n")
    _write(tmp_path / "huge.py", "a = 1\n" * 200)

    config = ScanConfig(max_file_size_bytes=128)
    result = scan_repository(str(tmp_path), config=config)

    assert [f.relative_path for f in result.files] == ["small.py"]
    assert any("huge.py" in w and "oversized" in w for w in result.summary.warnings)
