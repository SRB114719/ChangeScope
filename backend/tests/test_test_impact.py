import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from app.analysis.scanner import scan_repository
from app.analysis.test_discovery import discover_tests
from app.analysis.test_recommender import analyze_test_impact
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


def test_discovery_pytest_and_unittest_conventions_and_parse_errors(tmp_path: Path) -> None:
    _write(
        tmp_path / "tests" / "test_math.py",
        (
            "def test_add():\n"
            "    assert 1 + 1 == 2\n\n"
            "class TestCalculator:\n"
            "    def test_multiply(self):\n"
            "        assert 2 * 3 == 6\n"
        ),
    )
    _write(
        tmp_path / "tests" / "orders_test.py",
        (
            "import unittest\n\n"
            "class OrderSuite(unittest.TestCase):\n"
            "    def test_total(self):\n"
            "        self.assertEqual(1, 1)\n"
        ),
    )
    _write(
        tmp_path / "tests" / "test_broken.py",
        "def test_bad(:\n    pass\n",
    )
    # Non-test module whose name begins with test_ containing a dataclass (must NOT be collected)
    _write(
        tmp_path / "app" / "test_helpers.py",
        (
            "from dataclasses import dataclass\n\n"
            "@dataclass\n"
            "class TestConfig:\n"
            "    value: int = 1\n"
        ),
    )

    scan = scan_repository(str(tmp_path))
    discovery = discover_tests(scan)

    paths = [tf.relative_path for tf in discovery.test_files]
    assert paths == [
        "tests/orders_test.py",
        "tests/test_broken.py",
        "tests/test_math.py",
    ]

    by_qual = {(t.relative_path, t.qualified_name): t for t in discovery.tests}
    assert by_qual[("tests/test_math.py", "test_add")].framework == "pytest"
    assert by_qual[("tests/test_math.py", "test_add")].test_type == "function"
    assert by_qual[("tests/test_math.py", "TestCalculator.test_multiply")].framework == "pytest"
    assert by_qual[("tests/test_math.py", "TestCalculator.test_multiply")].test_type == "method"
    assert by_qual[("tests/orders_test.py", "OrderSuite.test_total")].framework == "unittest"
    assert by_qual[("tests/orders_test.py", "OrderSuite.test_total")].test_type == "method"

    broken_file = next(tf for tf in discovery.test_files if tf.relative_path == "tests/test_broken.py")
    assert broken_file.parse_error is not None
    assert any("test_broken.py" in lim for lim in discovery.limitations)


def test_symbol_mapping_direct_indirect_multiple_tests_and_deduplication(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(tmp_path / "pkg" / "__init__.py", "")
    _write(
        tmp_path / "pkg" / "pricing.py",
        (
            "def apply_discount(price):\n"
            "    return price * 0.9\n\n"
            "def tax_rate():\n"
            "    return 0.1\n"
        ),
    )
    _write(
        tmp_path / "pkg" / "checkout.py",
        (
            "from .pricing import apply_discount\n\n"
            "def total_price(price):\n"
            "    return apply_discount(price)\n"
        ),
    )
    _write(
        tmp_path / "pkg" / "reporting.py",
        (
            "from .checkout import total_price\n\n"
            "def build_report(price):\n"
            "    return f'Total: {total_price(price)}'\n"
        ),
    )
    _write(
        tmp_path / "pkg" / "untested.py",
        "from .pricing import apply_discount\n\ndef orphan(p):\n    return apply_discount(p)\n",
    )

    # Multiple tests for pricing + one test referencing both pricing and checkout (must deduplicate!)
    _write(
        tmp_path / "tests" / "test_pricing.py",
        (
            "from pkg.pricing import apply_discount\n"
            "from pkg.checkout import total_price\n\n"
            "def test_discount_basic():\n"
            "    assert apply_discount(100) == 90\n\n"
            "def test_discount_and_checkout():\n"
            "    assert apply_discount(100) == total_price(100)\n\n"
            "def test_module_only_unrelated():\n"
            "    assert True\n"
        ),
    )
    # Test referencing indirect dependant reporting
    _write(
        tmp_path / "tests" / "test_reporting.py",
        (
            "import pkg.reporting as rep\n\n"
            "def test_report_output():\n"
            "    assert 'Total' in rep.build_report(10)\n"
        ),
    )
    _commit_all(tmp_path, "initial")

    # Modify apply_discount in pkg/pricing.py
    _write(
        tmp_path / "pkg" / "pricing.py",
        (
            "def apply_discount(price):\n"
            "    return price * 0.85\n\n"
            "def tax_rate():\n"
            "    return 0.1\n"
        ),
    )

    result = analyze_test_impact(str(tmp_path))

    recs_by_name = {r.qualified_name: r for r in result.recommended_tests}
    # No duplicate recommendations
    rec_ids = [r.test_id for r in result.recommended_tests]
    assert len(rec_ids) == len(set(rec_ids))

    # Direct symbol references to changed function -> Directly relevant
    assert recs_by_name["test_discount_basic"].category == "Directly relevant"
    assert recs_by_name["test_discount_and_checkout"].category == "Directly relevant"
    assert "pkg.pricing.apply_discount" in recs_by_name["test_discount_and_checkout"].associated_changed_components
    assert len(recs_by_name["test_discount_and_checkout"].associated_affected_components) >= 1

    # Module-level import without symbol ref inside test body -> Related (not Directly relevant!)
    assert recs_by_name["test_module_only_unrelated"].category == "Related"

    # Direct symbol ref to Indirect affected dependant -> Related
    assert recs_by_name["test_report_output"].category == "Related"

    # Unmapped affected component (pkg.untested) is flagged as a testing gap
    unmapped_ids = {u.node_id for u in result.unmapped_components}
    assert "module:pkg.untested" in unmapped_ids
    assert result.summary.unmapped_component_count >= 1


def test_empty_test_suite_and_empty_diff(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(tmp_path / "core.py", "def run():\n    return 1\n")
    _commit_all(tmp_path, "init")

    # Empty diff -> 0 recommendations, 0 unmapped
    empty_diff = analyze_test_impact(str(tmp_path))
    assert empty_diff.summary.total_tests == 0
    assert empty_diff.summary.recommended_test_count == 0
    assert empty_diff.summary.unmapped_component_count == 0

    # Modify core.py with no test files in repo -> core is reported as unmapped
    _write(tmp_path / "core.py", "def run():\n    return 2\n")
    no_tests = analyze_test_impact(str(tmp_path))
    assert no_tests.summary.total_test_files == 0
    assert no_tests.summary.recommended_test_count == 0
    assert any(u.node_id == "module:core" for u in no_tests.unmapped_components)
    assert any("No Python test files" in lim for lim in no_tests.limitations)


def test_test_impact_api_endpoint_and_ref_range(tmp_path: Path) -> None:
    _init_git_repo(tmp_path)
    _write(tmp_path / "billing.py", "def invoice(x):\n    return x\n")
    _write(
        tmp_path / "test_billing.py",
        "from billing import invoice\n\ndef test_invoice():\n    assert invoice(5) == 5\n",
    )
    base_sha = _commit_all(tmp_path, "base")

    _write(tmp_path / "billing.py", "def invoice(x):\n    return x + 1\n")
    target_sha = _commit_all(tmp_path, "update billing")

    resp = client.post(
        "/api/repositories/test-impact",
        json={
            "path": str(tmp_path),
            "base_ref": base_sha,
            "target_ref": target_sha,
        },
    )
    assert resp.status_code == 200
    body = resp.json()

    assert set(body.keys()) == {
        "git_info",
        "summary",
        "test_files",
        "tests",
        "mappings",
        "recommended_tests",
        "unmapped_components",
        "limitations",
        "warnings",
    }
    assert body["summary"]["total_tests"] == 1
    assert body["summary"]["recommended_test_count"] == 1
    assert body["summary"]["directly_relevant_count"] == 1
    assert body["recommended_tests"][0]["qualified_name"] == "test_invoice"
    assert body["recommended_tests"][0]["category"] == "Directly relevant"

    # Invalid ref -> 400
    bad_ref = client.post(
        "/api/repositories/test-impact",
        json={"path": str(tmp_path), "base_ref": "nonexistent-ref"},
    )
    assert bad_ref.status_code == 400

    # Missing repo -> 404
    missing = client.post(
        "/api/repositories/test-impact",
        json={"path": str(tmp_path / "missing")},
    )
    assert missing.status_code == 404
