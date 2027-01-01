# ChangeScope Architecture

## Overview

ChangeScope is structured as a simple, two-tier monorepo consisting of an interactive browser frontend and a lightweight Python backend API. Both services are independently runnable and communicate over HTTP/JSON.

```text
+--------------------------------------------------+
|             Frontend (React + Vite)              |
|  Left: Repository Explorer (Path Input & Files)  |
|  Centre: Interactive Graph Canvas (React Flow)   |
|  Right: Context & Analysis Inspector (Metadata)  |
+------------------------+-------------------------+
                         | HTTP / JSON (/api/*)
                         v
+--------------------------------------------------+
|              Backend (FastAPI)                   |
|  API Layer:      app/api/ (health, scan)         |
|  Analysis Layer: app/analysis/scanner.py         |
|  Configuration:  app/core/config.py              |
|  Future Modules: AST parsing, NetworkX graphs,   |
|                  impact & test recommendation    |
+--------------------------------------------------+
```

## Frontend Architecture (`frontend/`)

- **Entry point:** `src/main.tsx` mounts `src/App.tsx` and loads React Flow styles alongside global design tokens.
- **Types & API client:**
  - `src/types/repository.ts` defines TypeScript interfaces for scan summaries and discovered Python file metadata.
  - `src/services/api.ts` communicates with `POST /api/repositories/scan` and surfaces structured API errors.
- **Design tokens & styling:**
  - `src/styles/tokens.css` defines the midnight/navy colour palette, subtle cyan/lavender/blue accents, typography, and layout dimensions.
  - `src/styles/global.css` sets base resets and dark overrides for React Flow controls.
  - `src/styles/shell.css` styles the three-pane workspace layout and scanner controls.
- **Application shell (`src/components/`):**
  - `AppShell.tsx` manages repository scan state and coordinates the top bar and three-pane workspace grid.
  - `TopBar.tsx` displays product identity and the active repository name.
  - `ExplorerPanel.tsx` provides the local repository path input, scan trigger, loading/error states, summary counts, and discovered Python file list.
  - `GraphCanvas.tsx` mounts the `@xyflow/react` viewport (ready for M3 dependency graph rendering).
  - `InspectorPanel.tsx` displays repository summary metrics, discovered packages, warnings, and selected file metadata.
- **Development proxy:** `vite.config.ts` proxies `/api` requests to `http://127.0.0.1:8000` so the frontend can talk to the backend without CORS issues in local development.

## Backend Architecture (`backend/`)

- **Application factory:** `app/main.py` creates the FastAPI instance, configures CORS for local development, and registers routers under the `/api` prefix.
- **Configuration:** `app/core/config.py` reads environment variables with sensible local defaults.
- **API routes:**
  - `app/api/health.py` exposes `GET /api/health` for liveness verification.
  - `app/api/scan.py` exposes `POST /api/repositories/scan` with Pydantic request/response models and structured HTTP error mapping (`400`, `403`, `404`).
- **Repository scanner (`app/analysis/scanner.py`):**
  - Independent of the future dependency graph engine so M3 can build directly on top of its structured output.
  - Uses centralised exclusion rules (`ScanConfig`) to skip `.git`, virtual environments, `node_modules`, `__pycache__`, `.pytest_cache`, `dist`, `build`, `*.egg-info`, and compiled/generated Python artefacts.
  - Validates repository roots safely, does not follow symlinks outside the supplied root, handles unreadable paths gracefully, and extracts relative path, dotted module name, package membership, file size, and line count for each `.py` file.
- **Planned extensions (M3+):**
  - Python AST static analysis to extract module, class, and function dependencies.
  - NetworkX directed graph construction for dependency traversal and change-impact propagation.
  - Regression test mapping and recommendation endpoints.
  - Optional SQLite persistence only if caching or historical analysis is required.

## Testing Strategy

- **Backend:** Pytest with FastAPI's `TestClient` (`backend/tests/`).
- **Frontend:** TypeScript strict type checking (`npm run typecheck`) and Vite production builds (`npm run build`), with dedicated component/unit test tooling to be introduced as interactive features grow.
