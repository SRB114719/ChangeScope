from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.analysis.graph_builder import build_dependency_graph
from app.analysis.scanner import InvalidRepositoryPathError, RepositoryNotFoundError
from app.main import app

client = TestClient(app)


def _write(path: Path, content: str = "") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def test_simple_absolute_imports_and_node_edge_metadata(tmp_path: Path) -> None:
    _write(
        tmp_path / "helpers.py",
        "def compute(x):\n    return x * 2\n",
    )
    _write(
        tmp_path / "main.py",
        "import helpers\n\ndef run():\n    return helpers.compute(2)\n",
    )

    result = build_dependency_graph(str(tmp_path))

    nodes_by_id = {node.id: node for node in result.nodes}
    assert "module:helpers" in nodes_by_id
    assert "module:main" in nodes_by_id
    assert "function:helpers.compute" in nodes_by_id
    assert "function:main.run" in nodes_by_id

    helpers_fn = nodes_by_id["function:helpers.compute"]
    assert helpers_fn.type == "Function"
    assert helpers_fn.name == "compute"
    assert helpers_fn.qualified_name == "helpers.compute"
    assert helpers_fn.module == "helpers"
    assert helpers_fn.relative_path == "helpers.py"
    assert helpers_fn.line_number == 1

    import_edges = [e for e in result.edges if e.relationship == "IMPORTS"]
    assert len(import_edges) == 1
    assert import_edges[0].source == "module:main"
    assert import_edges[0].target == "module:helpers"
    assert import_edges[0].line_number == 1
    assert import_edges[0].imported_names == ["helpers"]

    defines_edges = {(e.source, e.target) for e in result.edges if e.relationship == "DEFINES"}
    assert ("module:helpers", "function:helpers.compute") in defines_edges
    assert ("module:main", "function:main.run") in defines_edges


def test_relative_imports_nested_packages_and_init(tmp_path: Path) -> None:
    _write(tmp_path / "pkg" / "__init__.py", "from .sub import service\n")
    _write(tmp_path / "pkg" / "common.py", "VERSION = '1.0'\n")
    _write(tmp_path / "pkg" / "sub" / "__init__.py", "")
    _write(
        tmp_path / "pkg" / "sub" / "service.py",
        "from ..common import VERSION\nfrom . import repo\n",
    )
    _write(tmp_path / "pkg" / "sub" / "repo.py", "class Repo:\n    pass\n")

    result = build_dependency_graph(str(tmp_path))

    import_pairs = {(e.source, e.target) for e in result.edges if e.relationship == "IMPORTS"}
    assert ("module:pkg", "module:pkg.sub.service") in import_pairs
    assert ("module:pkg.sub.service", "module:pkg.common") in import_pairs
    assert ("module:pkg.sub.service", "module:pkg.sub.repo") in import_pairs

    contains_pairs = {(e.source, e.target) for e in result.edges if e.relationship == "CONTAINS"}
    assert ("module:pkg", "module:pkg.common") in contains_pairs
    assert ("module:pkg", "module:pkg.sub") in contains_pairs
    assert ("module:pkg.sub", "module:pkg.sub.service") in contains_pairs
    assert ("module:pkg.sub", "module:pkg.sub.repo") in contains_pairs

    assert result.unresolved_imports == []


def test_classes_functions_and_methods_discovery(tmp_path: Path) -> None:
    _write(
        tmp_path / "models.py",
        (
            "def standalone():\n"
            "    return 1\n\n"
            "async def fetch_async():\n"
            "    return 2\n\n"
            "class User:\n"
            "    def __init__(self, name):\n"
            "        self.name = name\n\n"
            "    async def save(self):\n"
            "        return True\n\n"
            "    class Meta:\n"
            "        def describe(self):\n"
            "            return 'meta'\n"
        ),
    )

    result = build_dependency_graph(str(tmp_path))
    nodes_by_id = {node.id: node for node in result.nodes}

    assert nodes_by_id["function:models.standalone"].line_number == 1
    assert nodes_by_id["function:models.fetch_async"].line_number == 4
    assert nodes_by_id["class:models.User"].line_number == 7
    assert nodes_by_id["method:models.User.__init__"].line_number == 8
    assert nodes_by_id["method:models.User.save"].line_number == 11
    assert nodes_by_id["class:models.User.Meta"].line_number == 14
    assert nodes_by_id["method:models.User.Meta.describe"].line_number == 15

    assert result.summary.module_count == 1
    assert result.summary.class_count == 2
    assert result.summary.function_count == 2
    assert result.summary.method_count == 3

    contains_pairs = {(e.source, e.target) for e in result.edges if e.relationship == "CONTAINS"}
    assert ("class:models.User", "method:models.User.__init__") in contains_pairs
    assert ("class:models.User", "method:models.User.save") in contains_pairs
    assert ("class:models.User", "class:models.User.Meta") in contains_pairs
    assert ("class:models.User.Meta", "method:models.User.Meta.describe") in contains_pairs


def test_multiple_imports_and_duplicate_relationship_prevention(tmp_path: Path) -> None:
    _write(tmp_path / "utils.py", "def a():\n    pass\n\ndef b():\n    pass\n")
    _write(
        tmp_path / "consumer.py",
        (
            "from utils import a, b\n"
            "import utils\n"
            "from utils import a as a_alias\n"
        ),
    )

    result = build_dependency_graph(str(tmp_path))

    import_edges = [e for e in result.edges if e.relationship == "IMPORTS"]
    assert len(import_edges) == 1
    edge = import_edges[0]
    assert edge.source == "module:consumer"
    assert edge.target == "module:utils"
    assert edge.line_number == 1
    assert edge.line_numbers == [1, 2, 3]
    assert edge.imported_names == ["a", "b", "utils"]


def test_external_stdlib_and_unresolved_imports_separated(tmp_path: Path) -> None:
    _write(tmp_path / "pkg" / "__init__.py", "")
    _write(
        tmp_path / "pkg" / "worker.py",
        (
            "import os\n"
            "from pathlib import Path\n"
            "import requests\n"
            "from fastapi import FastAPI\n"
            "from pkg.missing_mod import something\n"
            "from ...outside import nope\n"
        ),
    )
    _write(tmp_path / "standalone.py", "from .sibling import thing\n")

    result = build_dependency_graph(str(tmp_path))

    # No false internal IMPORTS edges for stdlib, third-party, or unresolved imports
    import_edges = [e for e in result.edges if e.relationship == "IMPORTS"]
    assert import_edges == []

    ext_by_target = {(e.target, e.category) for e in result.external_imports}
    assert ("os", "stdlib") in ext_by_target
    assert ("pathlib", "stdlib") in ext_by_target
    assert ("requests", "third_party") in ext_by_target
    assert ("fastapi", "third_party") in ext_by_target
    assert result.summary.external_import_count == 4

    unresolved_targets = {u.target for u in result.unresolved_imports}
    assert "pkg.missing_mod.something" in unresolved_targets
    assert "...outside.nope" in unresolved_targets
    assert ".sibling.thing" in unresolved_targets
    assert result.summary.unresolved_import_count == 3


def test_circular_module_dependencies(tmp_path: Path) -> None:
    _write(tmp_path / "a.py", "import b\n")
    _write(tmp_path / "b.py", "import a\n")

    result = build_dependency_graph(str(tmp_path))

    import_pairs = {(e.source, e.target) for e in result.edges if e.relationship == "IMPORTS"}
    assert import_pairs == {
        ("module:a", "module:b"),
        ("module:b", "module:a"),
    }
    assert result.summary.imports_edge_count == 2


def test_empty_and_invalid_repositories(tmp_path: Path) -> None:
    empty_result = build_dependency_graph(str(tmp_path))
    assert empty_result.summary.total_nodes == 0
    assert empty_result.summary.total_edges == 0
    assert empty_result.nodes == []
    assert empty_result.edges == []
    assert empty_result.unresolved_imports == []

    with pytest.raises(RepositoryNotFoundError):
        build_dependency_graph(str(tmp_path / "nonexistent"))

    with pytest.raises(InvalidRepositoryPathError):
        build_dependency_graph("   ")


def test_graph_api_endpoint_response_structure_and_errors(tmp_path: Path) -> None:
    _write(tmp_path / "app_pkg" / "__init__.py", "")
    _write(tmp_path / "app_pkg" / "core.py", "class Engine:\n    def run(self):\n        pass\n")
    _write(
        tmp_path / "app_pkg" / "cli.py",
        "import json\nfrom .core import Engine\nfrom .ghost import missing\n",
    )

    resp = client.post("/api/repositories/graph", json={"path": str(tmp_path)})
    assert resp.status_code == 200
    body = resp.json()

    assert set(body.keys()) == {
        "summary",
        "nodes",
        "edges",
        "external_imports",
        "unresolved_imports",
    }
    assert body["summary"]["module_count"] == 3
    assert body["summary"]["class_count"] == 1
    assert body["summary"]["method_count"] == 1
    assert body["summary"]["imports_edge_count"] == 1
    assert body["summary"]["external_import_count"] == 1
    assert body["summary"]["unresolved_import_count"] == 1

    # Invalid path -> 400
    bad_resp = client.post("/api/repositories/graph", json={"path": ""})
    assert bad_resp.status_code == 400

    # Missing path -> 404
    missing_resp = client.post(
        "/api/repositories/graph", json={"path": str(tmp_path / "missing")}
    )
    assert missing_resp.status_code == 404
