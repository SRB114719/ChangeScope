from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.graph import router as graph_router
from app.api.health import router as health_router
from app.api.impact import router as impact_router
from app.api.scan import router as scan_router
from app.api.tests_impact import router as tests_impact_router
from app.core.config import settings


def create_app() -> FastAPI:
    """Create and configure the ChangeScope FastAPI application."""
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(health_router, prefix="/api")
    application.include_router(scan_router, prefix="/api")
    application.include_router(graph_router, prefix="/api")
    application.include_router(impact_router, prefix="/api")
    application.include_router(tests_impact_router, prefix="/api")
    return application


app = create_app()
