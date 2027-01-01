# ChangeScope Architecture

## Overview

ChangeScope is structured as a simple, two-tier monorepo consisting of an interactive browser frontend and a lightweight Python backend API. Both services are independently runnable and communicate over HTTP/JSON.

```text
+--------------------------------------------------+
|             Frontend (React + Vite)              |
|  Left: Repository Explorer (Scan & Graph Trigger)|
|  Centre: Interactive Graph Canvas (React Flow)   |
|  Right: Context & Analysis Inspector (Stats)     |
+------------------------+-------------------------+
                         | HTTP / JSON (/api/*)
                         v
+--------------------------------------------------+
|              Backend (FastAPI)                   |
|  API Layer:      app/api/ (health, scan, graph)  |
|  Analysis Layer: app/analysis/                   |
|    - scanner.py          (M2 file discovery)     |
|    - ast_extractor.py    (M3 Python AST parsing) |
|    - import_resolver.py  (M3 import resolution)  |
|    - graph_builder.py    (M3 NetworkX graph)     |
|  Configuration:  app/core/config.py              |
|  Future Modules: impact & test recommendation    |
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
- **Analysis pipeline (`app/analysis/`):**
  - `scanner.py` (M2): Recursively discovers Python files and packages using centralised exclusions (`ScanConfig`) and safe path validation.
  - `ast_extractor.py` (M3): Uses Python's standard-library `ast` module to extract classes (including nested classes), functions, methods, `import` / `from ... import` statements, relative import levels, and line numbers while handling syntax errors gracefully.
  - `import_resolver.py` (M3): Resolves absolute and relative imports against the scanned repository module index, separating internal dependencies from standard-library, third-party, and unresolved imports.
  - `graph_builder.py` (M3): Constructs a deterministic NetworkX `MultiDiGraph` with stable node IDs (`Module`, `Class`, `Function`, `Method`) and deduplicated directed relationships (`IMPORTS`, `DEFINES`, `CONTAINS`).
- **Planned extensions (M4+):**
  - Interactive React Flow graph visualisation and layout in the frontend.
  - Change-impact propagation and regression test recommendation endpoints.
  - Optional SQLite persistence only if caching or historical analysis is required.

## Testing Strategy

- **Backend:** Pytest with FastAPI's `TestClient` (`backend/tests/`).
- **Frontend:** TypeScript strict type checking (`npm run typecheck`) and Vite production builds (`npm run build`), with dedicated component/unit test tooling to be introduced as interactive features grow.
