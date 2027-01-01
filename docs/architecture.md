# ChangeScope Architecture

## Overview

ChangeScope is structured as a simple, two-tier monorepo consisting of an interactive browser frontend and a lightweight Python backend API. Both services are independently runnable and communicate over HTTP/JSON.

```text
+--------------------------------------------------+
|             Frontend (React + Vite)              |
|  Left: Repository Explorer                       |
|  Centre: Interactive Graph Canvas (React Flow)   |
|  Right: Context & Analysis Inspector             |
+------------------------+-------------------------+
                         | HTTP / JSON (/api/*)
                         v
+--------------------------------------------------+
|              Backend (FastAPI)                   |
|  API Layer:      app/api/                        |
|  Configuration:  app/core/config.py              |
|  Future Modules: AST parsing, NetworkX graphs,   |
|                  impact & test recommendation    |
+--------------------------------------------------+
```

## Frontend Architecture (`frontend/`)

- **Entry point:** `src/main.tsx` mounts `src/App.tsx` and loads React Flow styles alongside global design tokens.
- **Design tokens & styling:**
  - `src/styles/tokens.css` defines the midnight/navy colour palette, subtle cyan/lavender/blue accents, typography, and layout dimensions.
  - `src/styles/global.css` sets base resets and dark overrides for React Flow controls.
  - `src/styles/shell.css` styles the three-pane workspace layout.
- **Application shell (`src/components/`):**
  - `AppShell.tsx` coordinates the top bar and three-pane workspace grid.
  - `TopBar.tsx` displays product identity.
  - `ExplorerPanel.tsx` reserves the left pane for repository browsing.
  - `GraphCanvas.tsx` mounts the `@xyflow/react` viewport as the central canvas.
  - `InspectorPanel.tsx` reserves the right pane for node context, impact details, and test recommendations.
- **Development proxy:** `vite.config.ts` proxies `/api` requests to `http://127.0.0.1:8000` so the frontend can talk to the backend without CORS issues in local development.

## Backend Architecture (`backend/`)

- **Application factory:** `app/main.py` creates the FastAPI instance, configures CORS for local development, and registers routers under the `/api` prefix.
- **Configuration:** `app/core/config.py` reads environment variables with sensible local defaults.
- **API routes:** `app/api/health.py` exposes `GET /api/health` for liveness verification.
- **Planned extensions (M2+):**
  - Repository scanning and Python AST static analysis to extract module, class, and function dependencies.
  - NetworkX directed graph construction for dependency traversal and change-impact propagation.
  - Regression test mapping and recommendation endpoints.
  - Optional SQLite persistence only if caching or historical analysis is required.

## Testing Strategy

- **Backend:** Pytest with FastAPI's `TestClient` (`backend/tests/`).
- **Frontend:** TypeScript strict type checking (`npm run typecheck`) and Vite production builds (`npm run build`), with dedicated component/unit test tooling to be introduced as interactive features grow.
