
import secrets
import string
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.room import Room
from app.models.question import Question
from app.services.qr_services import generate_qr_code
from app.services.question_loader import load_questions
from app.websocket.manager import manager
router = APIRouter(
    prefix="/rooms",
    tags=["Rooms"]
)
def generate_room_code():
    characters = string.ascii_uppercase + string.digits
    return "".join(
        secrets.choice(characters)
        for _ in range(6)
    )
@router.post("/create")
def create_room(db: Session = Depends(get_db)):
    code = generate_room_code()
    room = Room(code=code)
    db.add(room)
    db.flush()
    load_questions(db, room.id)
    db.commit()
    db.refresh(room)
    join_url = "http://192.168.0.213:5500/"
    qr_code = generate_qr_code(join_url)
    return {
        "room_id": room.id,
        "room_code": room.code,
        "join_url": join_url,
        "qr_code": qr_code,
        "questions_count": 25
    }
@router.post("/{room_code}/start")
async def start_game(
    room_code: str,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()
    if not room:
        raise HTTPException(404, "Room not found")
    if not room.is_active:
        raise HTTPException(400, "Room is closed")
    if room.is_started:
        raise HTTPException(400, "Game already started")

    questions = db.query(Question).filter(
        Question.room_id == room.id
    ).count()

    if questions == 0:
        raise HTTPException(400, "No questions in room")

    room.is_started = True
    db.commit()

    await manager.broadcast(room_code, {
        "type": "game_started"
    })

    return {
        "message": "Game started!",
        "room_code": room_code
    }


@router.post("/{room_code}/finish")
async def finish_game(
    room_code: str,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()

    if not room:
        raise HTTPException(404, "Room not found")

    if not room.is_started:
        raise HTTPException(400, "Game has not started")

    room.is_active = False
    db.commit()

    await manager.broadcast(room_code, {
        "type": "game_finished"
    })

    return {
        "message": "Game finished!",
        "room_code": room_code
    }
