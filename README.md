# ChangeScope

**ChangeScope** is a browser-based developer intelligence platform for Python repositories. It scans local codebases, parses Python ASTs into a directed dependency graph, visualises code relationships interactively, traces the blast radius of Git changes, and recommends targeted regression tests while surfacing potential testing gaps.

---

## Problem Statement

Before merging a change in a non-trivial Python codebase, engineers often need to answer three questions quickly:

1. **What depends on the code I just changed?** (Direct and transitive dependants across modules, classes, functions, and methods.)
2. **Which regression tests should I run first?** (Tests that directly exercise modified symbols versus broader related tests.)
3. **Where are my blind spots?** (Changed or affected components with no discovered test coverage.)

Manually grepping imports across packages is slow and error-prone, while running an entire test suite on every edit slows down local iteration.

## Why ChangeScope Is Useful

- **Evidence-backed static analysis:** Every dependency edge, impact path, and test recommendation explains *why* it appears — with file paths, line numbers, and preserved traversal chains.
- **Line-shift-aware AST diffing:** Comparing AST structures rather than relying on raw line-number overlap prevents unmodified functions from being falsely flagged simply because lines were inserted above them.
- **Interactive visual exploration:** The dependency graph is the central workspace, making tightly coupled modules, impact propagation, and testing gaps immediately legible.
- **Zero code execution:** ChangeScope never imports or executes code from the scanned repository.

---

## Key Capabilities

- **Recursive Python Repository Scanner:** Discovers Python packages, nested modules, and file metadata while excluding virtual environments, `.git`, caches, compiled artefacts, symlinks escaping the root, and oversized generated files.
- **Static AST Dependency Graph Engine:** Extracts `Module`, `Class`, `Function`, and `Method` nodes alongside `IMPORTS`, `DEFINES`, and `CONTAINS` relationships using Python's standard-library `ast` module and NetworkX, keeping standard-library, third-party, and unresolved imports cleanly separated.
- **Interactive Dependency Graph Visualisation:** Built with React Flow (`@xyflow/react`) and deterministic Dagre layered layout, featuring distinct colour identities (`Module` cyan, `Class` lavender, `Function` blue, `Method` violet), search, node-type filters, minimap, neighbourhood highlighting, focus mode, and a Context & Analysis inspector.
- **Git Change Impact Analysis:** Compares uncommitted changes against `HEAD` or two explicit Git references (e.g. `HEAD~1` → `HEAD`), identifies added/modified/deleted/renamed files and symbols, traces direct and transitive reverse dependencies safely through cycles, and highlights `Changed`, `Direct`, and `Indirect` components on the graph.
- **Test Impact Intelligence:** Discovers `pytest` and `unittest` suites, builds separated direct symbol-level, module-level, and heuristic test-to-code mappings, recommends deduplicated regression tests (`Directly relevant`, `Related`, `Potentially relevant`), and highlights affected components with no discovered test mappings.

---

## Application Screenshots

### Interactive Dependency Graph & Context Inspector
*Layered Dagre layout of `examples/sample_shop` with colour-coded `Module`, `Class`, `Function`, and `Method` nodes, neighbourhood highlighting, minimap, and incoming/outgoing dependency inspection.*

![ChangeScope Interactive Dependency Graph](docs/screenshots/dependency-graph.png)

### Git Change Impact & Test Recommendations
*Highlighting `Changed`, `Direct`, and `Indirect` components after modifying `shop/pricing.py::apply_discount`, displaying preserved dependency paths, recommended regression tests, and unmapped testing gaps.*

![ChangeScope Git Change Impact and Test Recommendations](docs/screenshots/change-impact-tests.png)

---

## Architecture Overview

ChangeScope uses a straightforward two-tier monorepo with an independently runnable React frontend and FastAPI backend communicating over HTTP/JSON:

```text
+--------------------------------------------------+
|             Frontend (React + Vite)              |
|  Left:   Repository Explorer & Impact Controls   |
|  Centre: Interactive Graph Canvas (React Flow)   |
|  Right:  Context & Analysis Inspector            |
+------------------------+-------------------------+
                         | HTTP / JSON (/api/*)
                         v
+--------------------------------------------------+
|              Backend (FastAPI)                   |
|  API Layer:      app/api/                        |
|  Analysis Layer: app/analysis/                   |
|    - scanner.py          (Repository discovery)  |
|    - ast_extractor.py    (Python AST parsing)    |
|    - import_resolver.py  (Import resolution)     |
|    - graph_builder.py    (NetworkX graph)        |
|    - git_analyzer.py     (Safe Git diffing)      |
|    - change_extractor.py (AST change diffing)    |
|    - impact_analyzer.py  (Reverse impact BFS)    |
|    - test_discovery.py   (pytest / unittest)     |
|    - test_mapper.py      (Test-to-code mapping)  |
|    - test_recommender.py (Test recommendations)  |
+--------------------------------------------------+
```

See [docs/architecture.md](docs/architecture.md) for detailed design notes, security boundaries, and scalability benchmarks.

---

## Technology Stack

- **Frontend:** React 18, TypeScript (strict mode), Vite, React Flow (`@xyflow/react`), Dagre (`@dagrejs/dagre`), Modern CSS with design tokens
- **Backend:** Python 3.11+, FastAPI, Uvicorn, NetworkX, Python standard-library `ast` module, Git CLI (non-shell subprocess calls)
- **Testing:** Pytest + FastAPI `TestClient` (`httpx`) for backend; TypeScript compiler (`tsc`) and Vite production builds for frontend

---

## Setup & Installation

### Prerequisites

- **Python 3.11+**
- **Node.js 20+** and **npm**
- **Git** available on `PATH`

### 1. Clone the Repository

```bash
git clone https://github.com/SRB114719/ChangeScope.git
cd ChangeScope
```

### 2. Backend Setup

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 3. Frontend Setup

```bash
cd frontend
npm install
```

---

## Running Locally

Start the backend and frontend in two separate terminals:

### Backend Server

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI interactive docs are served at `http://127.0.0.1:8000/docs`.

### Frontend Dev Server

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://127.0.0.1:8000` automatically.

---

## Using ChangeScope

### 1. Scan a Repository
Enter the local path to any Python repository in the **Repository Explorer** panel and click **Scan Repository**. ChangeScope recursively indexes Python files, packages, line counts, and file sizes.

### 2. Explore the Dependency Graph
Click **Generate Dependency Graph** to build and render the interactive graph. Use the floating toolbar to search by node or qualified name, toggle `Module`/`Class`/`Function`/`Method` filters, isolate a node's immediate neighbourhood with **Focus**, or reset the Dagre layout with **Reset View**.

### 3. Analyse Git Changes
In the **Git Impact & Tests** section:
- Leave **Base ref** blank to compare uncommitted working-tree changes against `HEAD`, or
- Supply explicit Git references (for example `HEAD~1` and `HEAD`, branch names, tags, or commit SHAs).

Click **Analyze Git Changes** to highlight `Changed`, `Direct`, and `Indirect` components on the graph and inspect preserved dependency paths in the right panel.

### 4. Generate Test Recommendations
Click **Recommend Tests** to discover `pytest` and `unittest` tests, map them to changed and affected components, inspect recommendation evidence, and identify unmapped components (potential testing gaps).

### Reproducible Sample Demonstration
An independent Python sample repository is included under [`examples/sample_shop/`](examples/sample_shop/). Follow [docs/demo-guide.md](docs/demo-guide.md) for a step-by-step reproducible walkthrough.

---

## API Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service liveness check |
| `POST` | `/api/repositories/scan` | Discover Python packages, modules, and file metadata |
| `POST` | `/api/repositories/graph` | Build directed AST + NetworkX dependency graph |
| `POST` | `/api/repositories/impact` | Analyse Git changes and trace affected dependants |
| `POST` | `/api/repositories/test-impact` | Recommend regression tests and highlight unmapped gaps |

Full request/response schemas and error semantics are documented in [docs/api.md](docs/api.md).

---

## Testing & Verification

### Backend Tests (Pytest)

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Frontend Typecheck & Production Build

```bash
cd frontend
npm run typecheck
npm run build
```

---

## Known Limitations

- **Static analysis only:** ChangeScope analyses source code via Python's `ast` module without executing repository code or tests. It cannot resolve dynamic imports (`importlib`), runtime monkeypatching, metaprogramming, or dependency injection performed solely at runtime (such as complex `conftest.py` fixtures).
- **Potential impact, not confirmed defects:** Identifying a component as `Direct` or `Indirect` means a static dependency path exists from changed code — it does not prove a runtime bug will occur.
- **No runtime coverage percentages:** Test recommendations are based on explicit static references and imports, not dynamic line/branch coverage execution.
- **Language scope:** Currently supports Python repositories only.

---

## Future Scope

- Call-graph and attribute-level static resolution for finer-grained function/method impact propagation.
- Optional SQLite snapshot persistence for comparing dependency graphs across releases.
- Support for additional languages (e.g., TypeScript/JavaScript via tree-sitter).
- Exportable impact reports (Markdown / JSON) for pull-request review summaries.

---

## Suggested GitHub Repository Metadata

- **Description:** *Interactive Python dependency graph visualiser, Git change impact analyser, and static regression test intelligence platform.*
- **Topics:** `python`, `static-analysis`, `ast`, `dependency-graph`, `change-impact-analysis`, `test-impact-analysis`, `fastapi`, `networkx`, `react`, `typescript`, `react-flow`, `developer-tools`
