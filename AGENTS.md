# AGENTS.md — ChangeScope Conventions & Working Guide

This document defines engineering conventions and boundaries for contributors and coding agents working on **ChangeScope**.

## 1. Product & Visual Direction

- Build a focused developer tool, not a generic admin dashboard.
- The interactive dependency graph is the visual centrepiece of the UI.
- Preserve the dark midnight/navy visual system defined in `frontend/src/styles/tokens.css` (midnight canvas, subtle cyan/lavender/blue accents, crisp typography).
- Keep the three-pane workspace layout:
  - Left: Repository Explorer
  - Centre: Interactive Dependency Graph Canvas (`@xyflow/react`)
  - Right: Context & Analysis Inspector

## 2. Architecture & Scope Rules

- Keep the architecture straightforward: a single React frontend and a single FastAPI backend.
- Do not introduce microservices, message queues, ORMs, or premature abstractions.
- Do not add placeholder features or mock data that pretend real analysis is happening.
- Do not add dependencies unless directly justified by the active milestone.
- Keep `frontend/` and `backend/` independently runnable.
- Introduce SQLite persistence only when a milestone explicitly requires it.

## 3. Frontend Conventions

- Stack: React 18, TypeScript (strict mode), Vite, `@xyflow/react`, and modern CSS with custom properties.
- Centralise colour, spacing, and typography tokens in `frontend/src/styles/tokens.css`.
- Keep components small, typed, and focused under `frontend/src/components/`.
- Prefer standard browser and React primitives over heavy UI component libraries.
- Verify TypeScript compilation (`npm run typecheck`) and production bundling (`npm run build`) before completing frontend changes.

## 4. Backend Conventions

- Stack: Python 3.11+, FastAPI, NetworkX, and Python's standard-library `ast` module.
- Use the virtual environment in `backend/.venv` for local execution and testing.
- Structure routes under `backend/app/api/`, configuration under `backend/app/core/`, and future analysis/graph logic under dedicated modules (e.g., `backend/app/services/` or `backend/app/analysis/`) only when needed.
- Write Pytest unit and API tests under `backend/tests/` for every new endpoint and analysis capability.

## 5. Git Hygiene

- Never commit `.venv/`, `node_modules/`, `dist/`, `.env*`, or local SQLite database files.
- Keep commits focused and aligned with milestone boundaries.
- Do not push to a remote repository unless explicitly instructed.
