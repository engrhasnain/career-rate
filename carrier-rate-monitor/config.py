from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    RATE_THRESHOLD: float = 1300.0
    NOTIFY_EMAIL_TO: str = "you@example.com"
    NOTIFY_EMAIL_FROM: str = "onboarding@resend.dev"
    RESEND_API_KEY: str = ""


settings = Settings()
