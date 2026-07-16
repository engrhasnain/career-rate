from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from checker import run_check
from state import runtime_state

app = FastAPI(title="Carrier Rate Monitor - MVP")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/check-rate")
def check_rate():
    return run_check()


class SettingsUpdate(BaseModel):
    rate_threshold: float
    notify_email_to: str


@app.get("/settings")
def get_settings():
    return runtime_state.as_dict()


@app.post("/settings")
def update_settings(payload: SettingsUpdate):
    runtime_state.rate_threshold = payload.rate_threshold
    runtime_state.notify_email_to = payload.notify_email_to
    return runtime_state.as_dict()


@app.get("/health")
def health():
    return {"status": "ok"}
