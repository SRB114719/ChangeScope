# ChangeScope API Reference

The ChangeScope FastAPI backend serves structured JSON endpoints under the `/api` prefix. Interactive OpenAPI documentation is also available locally at `http://127.0.0.1:8000/docs` when the backend server is running.

## Common Error Responses

All repository endpoints validate local paths and Git references safely and return consistent JSON errors:

| HTTP Status | Meaning |
| --- | --- |
| `400 Bad Request` | Empty/malformed path, path is not a directory, directory is not a Git repository, or invalid/unsafe Git reference |
| `403 Forbidden` | Insufficient filesystem permissions to read the repository root |
| `404 Not Found` | Repository directory does not exist |
| `500 Internal Server Error` | Unexpected Git subprocess failure or timeout |

Error body format:

```json
{
  "detail": "Human-readable error explanation"
}
```

---

## 1. Health Check

`GET /api/health`

Returns service liveness metadata.

```json
{
  "status": "ok",
  "service": "ChangeScope API",
  "version": "0.1.0"
}
```

---

## 2. Repository Scanner

`POST /api/repositories/scan`

Recursively discovers Python packages and source files while excluding `.git`, virtual environments, `node_modules`, `__pycache__`, `.pytest_cache`, `dist`, `build`, `*.egg-info`, compiled artefacts, symlinks outside the root, and oversized files (`> 2 MiB` by default).

**Request:**

```json
{
  "path": "/path/to/python-repo",
  "extra_excluded_dirs": []
}
```

**Response fields:**
- `summary`: `repository_path`, `repository_name`, `total_files`, `total_packages`, `total_lines`, `total_size_bytes`, `packages`, `warnings`
- `files`: list of `{ relative_path, module_name, package, is_package_init, size_bytes, line_count }`

---

## 3. Dependency Graph Generation

`POST /api/repositories/graph`

Parses discovered Python files with Python's `ast` module, resolves absolute and relative internal imports, and builds a deterministic NetworkX `MultiDiGraph`.

**Request:**

```json
{
  "path": "/path/to/python-repo",
  "extra_excluded_dirs": []
}
```

**Response fields:**
- `summary`: node counts (`module_count`, `class_count`, `function_count`, `method_count`), edge counts (`imports_edge_count`, `defines_edge_count`, `contains_edge_count`), `external_import_count`, `unresolved_import_count`, `warnings`
- `nodes`: `{ id, type, name, qualified_name, module, relative_path, line_number, package }`
- `edges`: `{ id, source, target, relationship, line_number, line_numbers, imported_names }`
- `external_imports`: `{ source_module, relative_path, target, category, line_number, raw_statement }` (`stdlib` or `third_party`)
- `unresolved_imports`: `{ source_module, relative_path, target, reason, line_number, raw_statement }`

---

## 4. Git Change Impact Analysis

`POST /api/repositories/impact`

Compares either the uncommitted working tree against `HEAD` (when `base_ref` and `target_ref` are omitted) or two explicit Git commits/references (e.g., `HEAD~1` and `HEAD`), diffs Python AST definitions while accounting for line shifts, and traces direct and transitive dependants through the dependency graph.

**Request:**

```json
{
  "path": "/path/to/git-python-repo",
  "base_ref": "HEAD~1",
  "target_ref": "HEAD",
  "extra_excluded_dirs": []
}
```

**Response fields:**
- `git_info`: `is_git_repository`, `current_branch`, `head_commit`, `has_commits`, `mode` (`working_tree` | `ref_range`), `baseline_ref`, `target_ref`
- `summary`: changed file/symbol counts, affected component counts (`changed_component_count`, `direct_affected_count`, `indirect_affected_count`), `uncertain_case_count`
- `changed_files`: per-file Git status, unified diff line ranges, changed symbols, and uncertain cases
- `changed_symbols`: added, modified, deleted, and renamed definitions with `matching_certainty` (`certain` | `uncertain`) and source evidence
- `affected_components`: deduplicated components classified as `Changed`, `Direct`, or `Indirect` with `reason` and preserved `dependency_paths`
- `uncertain_cases`: explicit list of parse errors, deleted modules, non-structural edits, or ambiguous symbol renames
- `warnings`: non-fatal warnings

---

## 5. Test Impact Intelligence

`POST /api/repositories/test-impact`

Discovers pytest and unittest tests, maps them statically to production modules and symbols, combines mappings with M5 Git change impact results, recommends targeted regression tests, and identifies affected components without discovered test mappings.

**Request:**

```json
{
  "path": "/path/to/git-python-repo",
  "base_ref": null,
  "target_ref": null,
  "extra_excluded_dirs": []
}
```

**Response fields:**
- `git_info`: Git repository and revision metadata
- `summary`: discovered test counts, static mapping count, recommendation breakdown (`directly_relevant_count`, `related_count`, `potentially_relevant_count`), and `unmapped_component_count`
- `test_files` & `tests`: discovered pytest/unittest files, classes, functions, and methods with source line numbers
- `mappings`: evidence-backed static mappings categorised by `evidence_type` (`symbol_reference`, `module_import`, `naming_heuristic`) and `evidence_strength` (`direct`, `module`, `heuristic`)
- `recommended_tests`: deduplicated recommendations categorised as `Directly relevant`, `Related`, or `Potentially relevant` with `reasons`, `associated_changed_components`, `associated_affected_components`, and `associated_node_ids`
- `unmapped_components`: changed or affected production components with zero discovered test mappings
- `limitations` & `warnings`: explicit static-analysis boundaries and non-fatal warnings
