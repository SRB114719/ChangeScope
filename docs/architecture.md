# ChangeScope Architecture

## Overview

ChangeScope is structured as a simple, two-tier monorepo consisting of an interactive browser frontend and a lightweight Python backend API. Both services are independently runnable and communicate over HTTP/JSON.

```text
+--------------------------------------------------+
|             Frontend (React + Vite)              |
|  Left: Repository Explorer (Scan, Graph, Impact, |
|        Recommended Tests & Testing Gaps)         |
|  Centre: Interactive Graph Canvas (React Flow)   |
|  Right: Context & Analysis Inspector (Paths,     |
|         Test Evidence & Limitations)             |
+------------------------+-------------------------+
                         | HTTP / JSON (/api/*)
                         v
+--------------------------------------------------+
|              Backend (FastAPI)                   |
|  API Layer:      app/api/ (health, scan, graph,  |
|                  impact, tests_impact)           |
|  Analysis Layer: app/analysis/                   |
|    - scanner.py          (M2 file discovery)     |
|    - ast_extractor.py    (M3 Python AST parsing) |
|    - import_resolver.py  (M3 import resolution)  |
|    - graph_builder.py    (M3 NetworkX graph)     |
|    - git_analyzer.py     (M5 safe Git diffing)   |
|    - change_extractor.py (M5 AST change diff)    |
|    - impact_analyzer.py  (M5 impact traversal)   |
|    - test_discovery.py   (M6 test discovery)     |
|    - test_mapper.py      (M6 test-code mapping)  |
|    - test_recommender.py (M6 test intelligence)  |
|  Configuration:  app/core/config.py              |
+--------------------------------------------------+
```

## Frontend Architecture (`frontend/`)

- **Entry point:** `src/main.tsx` mounts `src/App.tsx` and loads React Flow styles alongside global design tokens.
- **Types & API client:**
  - `src/types/repository.ts` defines TypeScript interfaces for scan summaries and discovered Python file metadata.
  - `src/types/graph.ts` defines TypeScript interfaces for dependency graph nodes, edges, summary statistics, and external/unresolved imports.
  - `src/services/api.ts` communicates with `POST /api/repositories/scan` and `POST /api/repositories/graph` with consistent error parsing.
- **Design tokens & styling:**
  - `src/styles/tokens.css` defines the midnight/navy colour palette, subtle cyan/lavender/blue accents, typography, and layout dimensions.
  - `src/styles/global.css` sets base resets and dark overrides for React Flow controls.
  - `src/styles/shell.css` styles the three-pane workspace layout, scanner controls, and graph statistics.
- **Application shell (`src/components/`):**
  - `AppShell.tsx` manages repository scan and dependency graph state across the three-pane workspace.
  - `TopBar.tsx` displays product identity and the active repository name.
  - `ExplorerPanel.tsx` provides the local repository path input, scan trigger, dependency graph generation trigger, loading/error states, summary counts, and discovered Python file list.
  - `GraphCanvas.tsx` mounts the `@xyflow/react` viewport and reports scan/graph generation status (full interactive node/edge visualisation arrives in M4).
  - `InspectorPanel.tsx` displays dependency graph statistics, unresolved imports, repository summary metrics, discovered packages, warnings, and selected file metadata.
- **Development proxy:** `vite.config.ts` proxies `/api` requests to `http://127.0.0.1:8000` so the frontend can talk to the backend without CORS issues in local development.

## Backend Architecture (`backend/`)

- **Application factory:** `app/main.py` creates the FastAPI instance, configures CORS for local development, and registers routers under the `/api` prefix.
- **Configuration:** `app/core/config.py` reads environment variables with sensible local defaults.
- **API routes:**
  - `app/api/health.py` exposes `GET /api/health` for liveness verification.
  - `app/api/scan.py` exposes `POST /api/repositories/scan` for repository discovery.
  - `app/api/graph.py` exposes `POST /api/repositories/graph` returning typed graph nodes, edges, summary statistics, external imports, and unresolved imports.
  - `app/api/impact.py` exposes `POST /api/repositories/impact` returning Git metadata, changed files/symbols, affected components classified as `Changed`, `Direct`, or `Indirect`, dependency paths, and uncertain cases.
  - `app/api/tests_impact.py` exposes `POST /api/repositories/test-impact` returning discovered tests, static test-to-code mappings, deduplicated regression test recommendations, unmapped affected components, and explicit analysis limitations.
- **Analysis pipeline (`app/analysis/`):**
  - `scanner.py` (M2): Recursively discovers Python files and packages using centralised exclusions (`ScanConfig`) and safe path validation.
  - `ast_extractor.py` (M3): Uses Python's standard-library `ast` module to extract classes (including nested classes), functions, methods, `import` / `from ... import` statements, relative import levels, and line numbers while handling syntax errors gracefully.
  - `import_resolver.py` (M3): Resolves absolute and relative imports against the scanned repository module index, separating internal dependencies from standard-library, third-party, and unresolved imports.
  - `graph_builder.py` (M3): Constructs a deterministic NetworkX `MultiDiGraph` with stable node IDs (`Module`, `Class`, `Function`, `Method`) and deduplicated directed relationships (`IMPORTS`, `DEFINES`, `CONTAINS`).
  - `git_analyzer.py` (M5): Runs safe non-shell `git` subprocess calls with strict reference validation to compare working tree vs `HEAD` or two explicit commits/references (detecting added, modified, deleted, and renamed files and unified diff line ranges).
  - `change_extractor.py` (M5): Compares baseline and current Python ASTs structurally (accounting for line shifts) to identify added, modified, deleted, and renamed classes/functions/methods while explicitly reporting uncertain matches and parse errors.
  - `impact_analyzer.py` (M5): Reuses M2 and M3 to trace reverse dependencies from changed anchors, preventing infinite loops on cycles, preserving multiple dependency paths, and explaining why each component is potentially affected without claiming confirmed runtime defects.
  - `test_discovery.py` (M6): Discovers pytest (`test_*.py`, `*_test.py`, `test_*` functions, `Test*` classes/methods) and `unittest.TestCase` tests with source locations and referenced identifiers.
  - `test_mapper.py` (M6): Maps discovered tests to production modules and symbols while keeping direct symbol references, module-level imports, and filename heuristics strictly separated.
  - `test_recommender.py` (M6): Combines M5 impact analysis with M6 test mappings to produce deduplicated `Directly relevant`, `Related`, and `Potentially relevant` recommendations, highlight unmapped affected components, and document static-analysis limitations without claiming runtime coverage percentages.

## Testing Strategy

- **Backend:** Pytest with FastAPI's `TestClient` (`backend/tests/`).
- **Frontend:** TypeScript strict type checking (`npm run typecheck`) and Vite production builds (`npm run build`), with dedicated component/unit test tooling to be introduced as interactive features grow.
