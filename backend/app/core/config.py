import os


class Settings:
    """Application configuration loaded from environment variables."""

    app_name: str = os.getenv("CHANGESCOPE_APP_NAME", "ChangeScope API")
    app_version: str = os.getenv("CHANGESCOPE_APP_VERSION", "0.1.0")
    cors_origins: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CHANGESCOPE_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]


settings = Settings()
