
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.database import engine, Base
from app import models
from app.router import rooms, players, game, questions

app = FastAPI(title="CODE QUIZ")

# CORS — для локальной разработки
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:5501",
        "http://localhost:5501",
        "http://192.168.0.213:5500"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Создание таблиц базы данных
Base.metadata.create_all(bind=engine)

# Подключение API
app.include_router(rooms.router)
app.include_router(players.router)
app.include_router(game.router)
app.include_router(questions.router)

# Подключение frontend
FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"

app.mount(
    "/",
    StaticFiles(directory=FRONTEND_DIR, html=True),
    name="frontend"
)

