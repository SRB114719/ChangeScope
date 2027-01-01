# ChangeScope

ChangeScope is a browser-based developer intelligence platform that analyses software repositories, visualises code dependencies, identifies potentially affected components after code changes, and recommends relevant regression tests.

## Project Status

**Milestone 3 (M3): Dependency Graph Engine** — Builds on M1 and M2 with a Python AST static-analysis engine (`backend/app/analysis/ast_extractor.py`), internal/external/unresolved import resolver (`backend/app/analysis/import_resolver.py`), NetworkX directed graph builder (`backend/app/analysis/graph_builder.py`), `POST /api/repositories/graph` API endpoint, comprehensive Pytest coverage, and frontend graph-generation controls and statistics. Interactive React Flow graph visualisation (M4) and change-impact analysis are scheduled for subsequent milestones.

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

- **Frontend:** React, TypeScript, Vite, React Flow (`@xyflow/react`), Modern CSS
- **Backend:** Python, FastAPI, Uvicorn, NetworkX, Python AST (standard library)
- **Testing:** Pytest (`httpx` + FastAPI `TestClient`) for backend; frontend testing tools to be added when needed
- **Storage:** SQLite only if and when persistence is required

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
