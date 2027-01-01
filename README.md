# ChangeScope

ChangeScope is a browser-based developer intelligence platform that analyses software repositories, visualises code dependencies, identifies potentially affected components after code changes, and recommends relevant regression tests.

## Project Status

**Milestone 5 (M5): Git Change Impact Analysis** — Adds evidence-backed Git change impact analysis on top of the M1–M4 scanner, dependency graph engine, and interactive React Flow visualisation. Detects uncommitted changes against `HEAD` or diffs two explicit Git references, identifies AST-level symbol changes (accounting for line shifts and flagging uncertain matches), traces direct and transitive dependants with preserved dependency paths, and highlights `Changed`, `Direct`, and `Indirect` components directly on the graph. Regression test recommendation is scheduled for M6.

## Repository Structure

```text
ChangeScope/
├── frontend/          # React + TypeScript + Vite web application
├── backend/           # FastAPI + NetworkX + Python AST backend service
├── docs/              # Architecture and technical documentation
│   └── architecture.md
├── .gitignore
├── README.md
└── AGENTS.md
```

## Technology Stack

- **Frontend:** React, TypeScript, Vite, React Flow (`@xyflow/react`), Dagre (`@dagrejs/dagre`), Modern CSS
- **Backend:** Python, FastAPI, Uvicorn, NetworkX, Python AST (standard library)
- **Testing:** Pytest (`httpx` + FastAPI `TestClient`) for backend; frontend testing tools to be added when needed
- **Storage:** SQLite only if and when persistence is required

## Interactive Graph Features (M4)

- **Layered Automatic Layout:** Deterministic left-to-right hierarchical layout via Dagre, handling connected components, disconnected modules, and isolated nodes cleanly.
- **Typed Nodes & Relationships:** Colour-coded custom nodes (`Module`, `Class`, `Function`, `Method`) with directional arrows distinguishing `IMPORTS`, `DEFINES`, and `CONTAINS` relationships.
- **Interactive Exploration:** Pan, zoom, minimap, fit-to-view, node dragging, search by name/qualified name, node-type filters, selection highlighting, focus mode (selected node + immediate neighbours), and reset view.
- **Context & Analysis Inspector:** Inspects selected node metadata, incoming/outgoing dependencies (clickable to navigate), and selected edge details (relationship type, endpoints, source lines, imported symbols).

## Local Setup

### Prerequisites

- Node.js 20+ and npm
- Python 3.11+

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Verify the health endpoint:

```text
GET http://127.0.0.1:8000/api/health
```

Scan a local Python repository:

```text
POST http://127.0.0.1:8000/api/repositories/scan
Content-Type: application/json

{
  "path": "C:\\path\\to\\your\\python-repo"
}
```

Generate a static dependency graph for a local Python repository:

```text
POST http://127.0.0.1:8000/api/repositories/graph
Content-Type: application/json

{
  "path": "C:\\path\\to\\your\\python-repo"
}
```

Analyse Git change impact (uncommitted changes against `HEAD`, or optional `base_ref` / `target_ref` comparison):

```text
POST http://127.0.0.1:8000/api/repositories/impact
Content-Type: application/json

{
  "path": "C:\\path\\to\\your\\git-python-repo",
  "base_ref": "HEAD~1",
  "target_ref": "HEAD"
}
```

Run backend tests:

```powershell
cd backend
.\.venv\Scripts\pytest.exe
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests to `http://127.0.0.1:8000` during local development.
