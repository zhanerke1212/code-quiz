import time

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi import HTTPException, Depends
from sqlalchemy.orm import Session

from app.websocket.manager import manager
from app.database import get_db
from app.models.room import Room
from app.models.player import Player
from app.models.question import Question
from app.models.answer import Answer
from app.models.player_answer import PlayerAnswer
from app.services.quiz_state import active_questions


router = APIRouter(tags=["Game"])


# WEBSOCKET
@router.websocket("/ws/rooms/{room_code}")
async def room_websocket(websocket: WebSocket, room_code: str):
    await manager.connect(websocket, room_code)

    await manager.broadcast(room_code, {
        "type": "player_connected"
    })

    try:
        while True:
            data = await websocket.receive_text()

            await manager.broadcast(room_code, {
                "type": "message",
                "data": data
            })

    except WebSocketDisconnect:
        manager.disconnect(websocket, room_code)

        await manager.broadcast(room_code, {
            "type": "player_disconnected"
        })


# ОТПРАВКА ОТВЕТА
@router.post("/rooms/{room_code}/answer")
def submit_answer(
    room_code: str,
    player_id: int,
    question_id: int,
    answer_id: int,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()

    if not room or not room.is_started or not room.is_active:
        raise HTTPException(404, "Active game not found")

    # Проверяем, активен ли вопрос
    current = active_questions.get(room_code)

    if not current:
        raise HTTPException(400, "No active question")

    if current["question_id"] != question_id:
        raise HTTPException(400, "This question is not active")

    # Проверяем, не закончился ли таймер
    if time.monotonic() > current["deadline"]:
        raise HTTPException(400, "Time is up")

    # Проверяем игрока
    player = db.query(Player).filter(
        Player.id == player_id,
        Player.room_id == room.id
    ).first()

    if not player:
        raise HTTPException(404, "Player not found")

    # Проверяем вопрос
    question = db.query(Question).filter(
        Question.id == question_id,
        Question.room_id == room.id
    ).first()

    if not question:
        raise HTTPException(404, "Question not found")

    # Проверяем ответ
    answer = db.query(Answer).filter(
        Answer.id == answer_id,
        Answer.question_id == question.id
    ).first()

    if not answer:
        raise HTTPException(404, "Answer not found")

    # Проверяем, отвечал ли игрок раньше
    previous = db.query(PlayerAnswer).filter(
        PlayerAnswer.player_id == player.id,
        PlayerAnswer.question_id == question.id
    ).first()

    if previous:
        raise HTTPException(400, "Already answered")

    # Начисляем баллы
    points = 4 if answer.is_correct else 0

    player.score += points

    result = PlayerAnswer(
        player_id=player.id,
        question_id=question.id,
        answer_id=answer.id,
        points=points
    )

    db.add(result)
    db.commit()
    db.refresh(player)

    return {
        "message": "Answer submitted",
        "correct": answer.is_correct,
        "points_earned": points,
        "total_score": player.score
    }


# ТАБЛИЦА ЛИДЕРОВ
@router.get("/rooms/{room_code}/leaderboard")
def get_leaderboard(
    room_code: str,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()

    if not room:
        raise HTTPException(404, "Room not found")

    players = db.query(Player).filter(
        Player.room_id == room.id
    ).order_by(
        Player.score.desc()
    ).all()

    return {
        "room_code": room_code,
        "leaderboard": [
            {
                "place": index + 1,
                "player_id": player.id,
                "nickname": player.nickname,
                "score": player.score
            }
            for index, player in enumerate(players)
        ]
    }