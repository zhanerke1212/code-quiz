from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base
from app import models
from app.router import rooms
from app.router import players
from app.router import game
from app.router import questions
app = FastAPI(title="CODE QUIZ")
# CORS — разрешаем frontend обращаться к backend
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
# СОЗДАНИЕ ТАБЛИЦ БАЗЫ ДАННЫХ
Base.metadata.create_all(bind=engine)
# ПОДКЛЮЧЕНИЕ ROUTERS
app.include_router(rooms.router)
app.include_router(players.router)
app.include_router(game.router)
app.include_router(questions.router)
@app.get("/")
def home():
    return {
        "message": "CODE QUIZ is running!"
    }
