PYTHON := $(if $(VIRTUAL_ENV),$(VIRTUAL_ENV),$(CURDIR)/backend/.venv)/bin/python

.PHONY: help db dev preview preview-research test test-backend test-frontend test-fast test-e2e lint build sync-api check-api

help:
	@printf '%s\n' \
	  'make dev            Start PostgreSQL, FastAPI and Vite' \
	  'make preview        Run the production build locally with disposable sample data' \
	  'make preview-research  Explore the library with sample notes and fake embeddings' \
	  'make db             Start the local PostgreSQL service' \
	  'make test           Run pytest and Vitest, including configured database tests' \
	  'make test-fast      Run backend and frontend tests without PostgreSQL' \
	  'make test-backend   Run pytest' \
	  'make test-frontend  Run Vitest' \
	  'make test-e2e       Run Playwright against a disposable Docker stack' \
	  'make lint           Check lint, formatting and TypeScript' \
	  'make build          Build the frontend for production' \
	  'make sync-api       Regenerate OpenAPI and TypeScript files' \
	  'make check-api      Verify pinned tools and both generated files without writing'

db:
	docker compose -f docker-compose.dev.yml up -d --wait db

dev: db
	"$(PYTHON)" scripts/dev.py

preview:
	python3 scripts/preview.py

preview-research:
	python3 scripts/preview.py --research

test: test-backend test-frontend

test-backend:
	cd backend && "$(PYTHON)" -m pytest

test-frontend:
	npm --prefix frontend test

test-e2e:
	npm --prefix frontend run test:e2e

test-fast: test-frontend
	cd backend && TEST_DATABASE_URL='' "$(PYTHON)" -m pytest --ignore=tests/integration

lint:
	cd backend && "$(PYTHON)" -m ruff check --config ruff.toml . ../scripts
	cd backend && "$(PYTHON)" -m ruff format --config ruff.toml --check . ../scripts
	npm --prefix frontend run lint
	npm --prefix frontend run format:check
	npm --prefix frontend run typecheck

build:
	VITE_API_URL=/api npm --prefix frontend run build

sync-api:
	./scripts/sync-api.sh

check-api:
	./scripts/sync-api.sh --check
