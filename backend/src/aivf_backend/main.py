"""FastAPI application. Run locally with: uv run uvicorn aivf_backend.main:app --port 8000"""

from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .analysis import router as analysis_router
from .assets import router as assets_router
from .auth import CurrentUser, current_user
from .config import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="AI Video Factory API",
        version=__version__,
        # Interactive docs are useful locally but expose the API shape; keep them local-only.
        docs_url="/docs",
        redoc_url=None,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        expose_headers=["Content-Range", "Accept-Ranges"],
        allow_headers=["Authorization", "Content-Type"],
    )

    app.include_router(assets_router)
    app.include_router(analysis_router)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @app.get("/api/me")
    def me(user: Annotated[CurrentUser, Depends(current_user)]) -> dict[str, str | None]:
        return {"id": user.id, "email": user.email}

    return app


app = create_app()
