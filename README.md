# ChangeScope

ChangeScope is a browser-based developer intelligence platform that analyses software repositories, visualises code dependencies, identifies potentially affected components after code changes, and recommends relevant regression tests.

## Project Status

**Milestone 1 (M1): Initial Project Setup** — Clean monorepo scaffold with an independently runnable React + TypeScript + Vite frontend shell (including React Flow and dark design tokens) and a FastAPI backend with a health endpoint. Repository scanning, AST analysis, dependency graphing, and impact recommendations are scheduled for subsequent milestones.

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
