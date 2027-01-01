import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.analysis.git_analyzer import (
    InvalidGitReferenceError,
    NotAGitRepositoryError,
)
from app.analysis.impact_analyzer import analyze_repository_impact
from app.main import app

client = TestClient(app)


def _git(repo: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(repo),
        capture_output=True,
        text=True,
        check=True,
    )
    return proc.stdout.strip()


def _write(path: Path, content: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def _init_git_repo(repo: Path) -> None:
    _git(repo, "init", "-b", "main")
    _git(repo, "config", "user.name", "Test Author")
    _git(repo, "config", "user.email", "test@example.com")


def _commit_all(repo: Path, message: str) -> str:
    _git(repo, "add", "-A")
    _git(repo, "commit", "-m", message)
    return _git(repo, "rev-parse", "HEAD")


def test_empty_diff_reports_zero_changes_and_affected(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(tmp_path / "app.py", "def run():\n    return 1\n")
    _commit_all(tmp_path, "initial")

    result = analyze_repository_impact(str(tmp_path))

    assert result.git_info.is_git_repository is True
    assert result.git_info.current_branch == "main"
    assert result.git_info.has_commits is True
    assert result.summary.total_changed_files == 0
    assert result.summary.total_affected_components == 0
    assert result.changed_files == []
    assert result.affected_components == []


def test_modified_function_accounts_for_line_shifts_and_traces_direct_and_transitive_dependants(
    tmp_path: Path,
) -> None:
    _init_git_repo(tmp_path)
    _write(tmp_path / "pkg" / "__init__.py", "")
    _write(
        tmp_path / "pkg" / "core.py",
        (
            "def unchanged_top():\n"
            "    return 1\n\n"
            "def calculate(x):\n"
            "    return x + 1\n\n"
            "def unchanged_bottom():\n"
            "    return 99\n"
        ),
    )
    _write(
        tmp_path / "pkg" / "service.py",
        "from .core import calculate\n\ndef handle(v):\n    return calculate(v)\n",
    )
    _write(
        tmp_path / "pkg" / "api.py",
        "from .service import handle\n\ndef endpoint():\n    return handle(5)\n",
    )
    _commit_all(tmp_path, "initial")

    # Insert extra lines above calculate AND modify calculate; unchanged_bottom shifts down
    # without changing its AST and must NOT be falsely flagged as modified.
    _write(
        tmp_path / "pkg" / "core.py",
        (
            "def unchanged_top():\n"
            "    return 1\n\n"
            "# Extra comment\n"
            "EXTRA_CONST = 10\n\n"
            "def calculate(x):\n"
            "    return x * 2 + EXTRA_CONST\n\n"
            "def unchanged_bottom():\n"
            "    return 99\n"
        ),
    )

    result = analyze_repository_impact(str(tmp_path))

    assert result.summary.modified_files == 1
    sym_by_name = {s.qualified_name: s for s in result.changed_symbols}
    assert "calculate" in sym_by_name
    assert sym_by_name["calculate"].change_type == "modified"
    assert sym_by_name["calculate"].matching_certainty == "certain"
    assert "unchanged_top" not in sym_by_name
    assert "unchanged_bottom" not in sym_by_name

    by_id = {c.node_id: c for c in result.affected_components}
    assert by_id["module:pkg.core"].impact_level == "Changed"
    assert by_id["function:pkg.core.calculate"].impact_level == "Changed"
    assert by_id["module:pkg.service"].impact_level == "Direct"
    assert by_id["module:pkg.api"].impact_level == "Indirect"
    assert by_id["function:pkg.service.handle"].impact_level == "Indirect"
    assert by_id["function:pkg.api.endpoint"].impact_level == "Indirect"

    # Verify dependency path evidence on transitive dependant
    api_paths = by_id["module:pkg.api"].dependency_paths
    assert len(api_paths) == 1
    assert [step.node_id for step in api_paths[0]] == [
        "module:pkg.core",
        "module:pkg.service",
        "module:pkg.api",
    ]
    assert "pkg.core" in by_id["module:pkg.api"].reason


def test_added_deleted_renamed_files_and_classes_methods(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(
        tmp_path / "models.py",
        (
            "class Order:\n"
            "    def total(self):\n"
            "        return 10\n\n"
            "    def deprecated(self):\n"
            "        return 0\n"
        ),
    )
    _write(tmp_path / "legacy.py", "def old_fn():\n    return 'old'\n")
    _write(tmp_path / "to_rename.py", "def helper():\n    return 42\n")
    _write(tmp_path / "consumer.py", "import legacy\nimport models\n")
    base_sha = _commit_all(tmp_path, "base")

    # Modify class method, delete method, add new method, delete legacy.py, rename to_rename.py, add new_mod.py
    _write(
        tmp_path / "models.py",
        (
            "class Order:\n"
            "    def total(self):\n"
            "        return 20\n\n"
            "    def summary(self):\n"
            "        return 'order'\n"
        ),
    )
    (tmp_path / "legacy.py").unlink()
    _git(tmp_path, "mv", "to_rename.py", "renamed_helper.py")
    _write(tmp_path / "new_mod.py", "def fresh():\n    return True\n")
    target_sha = _commit_all(tmp_path, "changes")

    result = analyze_repository_impact(
        str(tmp_path), base_ref=base_sha, target_ref=target_sha
    )

    assert result.git_info.mode == "ref_range"
    file_types = {f.relative_path: f.change_type for f in result.changed_files}
    assert file_types["models.py"] == "modified"
    assert file_types["legacy.py"] == "deleted"
    assert file_types["renamed_helper.py"] == "renamed"
    assert file_types["new_mod.py"] == "added"

    syms = {(s.relative_path, s.qualified_name): s.change_type for s in result.changed_symbols}
    assert syms[("models.py", "Order")] == "modified"
    assert syms[("models.py", "Order.total")] == "modified"
    assert syms[("models.py", "Order.deprecated")] == "deleted"
    assert syms[("models.py", "Order.summary")] == "added"
    assert syms[("new_mod.py", "fresh")] == "added"

    # Deleted module should generate an explicit uncertain case
    assert any(u.category == "deleted_module" for u in result.uncertain_cases)


def test_multiple_dependency_paths_and_circular_dependencies(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(tmp_path / "base.py", "VALUE = 1\n")
    _write(tmp_path / "left.py", "import base\n")
    _write(tmp_path / "right.py", "import base\n")
    _write(tmp_path / "top.py", "import left\nimport right\n")
    # Circular dependency pair: cycle_a <-> cycle_b, where cycle_a imports base
    _write(tmp_path / "cycle_a.py", "import base\nimport cycle_b\n")
    _write(tmp_path / "cycle_b.py", "import cycle_a\n")
    _commit_all(tmp_path, "initial diamond and cycle")

    _write(tmp_path / "base.py", "VALUE = 2\n")

    result = analyze_repository_impact(str(tmp_path))
    by_id = {c.node_id: c for c in result.affected_components}

    # Diamond: top is reachable via both left and right
    assert by_id["module:top"].impact_level == "Indirect"
    top_path_sigs = {tuple(s.node_id for s in p) for p in by_id["module:top"].dependency_paths}
    assert ("module:base", "module:left", "module:top") in top_path_sigs
    assert ("module:base", "module:right", "module:top") in top_path_sigs

    # Cycle terminates cleanly without duplicate components
    assert by_id["module:cycle_a"].impact_level == "Direct"
    assert by_id["module:cycle_b"].impact_level == "Indirect"
    node_ids = [c.node_id for c in result.affected_components]
    assert len(node_ids) == len(set(node_ids))


def test_uncertain_symbol_matching_and_parse_errors(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(
        tmp_path / "ambiguous.py",
        "def old_name(x):\n    return x + 1\n",
    )
    _write(tmp_path / "broken.py", "def ok():\n    return 1\n")
    _commit_all(tmp_path, "initial")

    # Rename AND edit body -> cannot confirm rename vs delete+add
    _write(
        tmp_path / "ambiguous.py",
        "def new_name(x, y):\n    return x * y + 5\n",
    )
    # Introduce syntax error in broken.py -> graceful fallback to module-level impact
    _write(tmp_path / "broken.py", "def ok(:\n    return 1\n")

    result = analyze_repository_impact(str(tmp_path))

    categories = {u.category for u in result.uncertain_cases}
    assert "uncertain_symbol_match" in categories
    assert "parse_error" in categories
    assert result.summary.uncertain_case_count >= 2


def test_invalid_git_repo_and_invalid_references(tmp_path: Path) -> None:
    # Plain non-git directory
    _write(tmp_path / "plain.py", "x = 1\n")
    with pytest.raises(NotAGitRepositoryError):
        analyze_repository_impact(str(tmp_path))

    # Valid git repo with invalid / unsafe references
    repo = tmp_path / "gitrepo"
    repo.mkdir()
    _init_git_repo(repo)
    _write(repo / "main.py", "x = 1\n")
    _commit_all(repo, "init")

    with pytest.raises(InvalidGitReferenceError):
        analyze_repository_impact(str(repo), base_ref="nonexistent-branch-xyz")

    with pytest.raises(InvalidGitReferenceError):
        analyze_repository_impact(str(repo), base_ref="--exec=whoami")

    # Standard relative commit syntax like HEAD~1 must be accepted safely
    _write(repo / "main.py", "x = 2\n")
    _commit_all(repo, "second")
    rel_result = analyze_repository_impact(str(repo), base_ref="HEAD~1", target_ref="HEAD")
    assert rel_result.summary.modified_files == 1


def test_impact_api_endpoint_response_structure_and_errors(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(tmp_path / "core.py", "def calc():\n    return 1\n")
    _write(tmp_path / "caller.py", "import core\n\ndef run():\n    return core.calc()\n")
    _commit_all(tmp_path, "init")

    _write(tmp_path / "core.py", "def calc():\n    return 2\n")

    resp = client.post("/api/repositories/impact", json={"path": str(tmp_path)})
    assert resp.status_code == 200
    body = resp.json()

    assert set(body.keys()) == {
        "git_info",
        "summary",
        "changed_files",
        "changed_symbols",
        "affected_components",
        "uncertain_cases",
        "warnings",
    }
    assert body["git_info"]["mode"] == "working_tree"
    assert body["summary"]["changed_python_files"] == 1
    assert body["summary"]["direct_affected_count"] == 1
    assert any(
        c["node_id"] == "module:caller" and c["impact_level"] == "Direct"
        for c in body["affected_components"]
    )

    # Invalid reference -> 400
    bad_ref_resp = client.post(
        "/api/repositories/impact",
        json={"path": str(tmp_path), "base_ref": "does-not-exist"},
    )
    assert bad_ref_resp.status_code == 400

    # Missing repo -> 404
    missing_resp = client.post(
        "/api/repositories/impact",
        json={"path": str(tmp_path / "missing_repo")},
    )
    assert missing_resp.status_code == 404
