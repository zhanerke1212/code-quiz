import asyncio
import time

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db, SessionLocal
from app.models.room import Room
from app.models.question import Question
from app.models.answer import Answer
from app.schemas.question import QuestionCreate
from app.websocket.manager import manager
from app.services.quiz_state import active_questions


router = APIRouter(
    prefix="/questions",
    tags=["Questions"]
)

active_quizzes = set()


# СОЗДАНИЕ ВОПРОСА
@router.post("/{room_code}")
def create_question(
    room_code: str,
    data: QuestionCreate,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()

    if not room:
        raise HTTPException(404, "Room not found")

    if room.is_started or not room.is_active:
        raise HTTPException(400, "Room is closed")

    if len(data.answers) != 4:
        raise HTTPException(400, "Exactly 4 answers required")

    correct_count = sum(
        answer.is_correct for answer in data.answers
    )

    if correct_count != 1:
        raise HTTPException(400, "Exactly 1 correct answer required")

    if data.time_limit <= 0:
        raise HTTPException(400, "Time limit must be positive")

    question = Question(
        text=data.text,
        time_limit=data.time_limit,
        room_id=room.id
    )

    db.add(question)
    db.commit()
    db.refresh(question)

    for item in data.answers:
        answer = Answer(
            text=item.text,
            is_correct=item.is_correct,
            question_id=question.id
        )
        db.add(answer)

    db.commit()

    return {
        "message": "Question created!",
        "question_id": question.id
    }


# ПОЛУЧЕНИЕ ВСЕХ ВОПРОСОВ
@router.get("/{room_code}")
def get_questions(
    room_code: str,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()

    if not room:
        raise HTTPException(404, "Room not found")

    questions = db.query(Question).filter(
        Question.room_id == room.id
    ).order_by(Question.id).all()

    result = []

    for question in questions:
        answers = db.query(Answer).filter(
            Answer.question_id == question.id
        ).all()

        result.append({
            "id": question.id,
            "text": question.text,
            "time_limit": question.time_limit,
            "answers": [
                {
                    "id": answer.id,
                    "text": answer.text
                }
                for answer in answers
            ]
        })

    return result


# ОТПРАВКА ОДНОГО ВОПРОСА
@router.post("/{room_code}/{question_id}/send")
async def send_question(
    room_code: str,
    question_id: int,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()

    if not room:
        raise HTTPException(404, "Room not found")

    if not room.is_started:
        raise HTTPException(400, "Game not started")

    question = db.query(Question).filter(
        Question.id == question_id,
        Question.room_id == room.id
    ).first()

    if not question:
        raise HTTPException(404, "Question not found")

    answers = db.query(Answer).filter(
        Answer.question_id == question.id
    ).all()

    active_questions[room_code] = {
        "question_id": question.id,
        "deadline": time.monotonic() + question.time_limit
    }

    await manager.broadcast(room_code, {
        "type": "new_question",
        "question": {
            "id": question.id,
            "text": question.text,
            "time_limit": question.time_limit,
            "answers": [
                {
                    "id": answer.id,
                    "text": answer.text
                }
                for answer in answers
            ]
        }
    })

    return {"message": "Question sent!"}


# АВТОМАТИЧЕСКАЯ ВИКТОРИНА
async def run_quiz(room_code: str):
    db = SessionLocal()

    try:
        room = db.query(Room).filter(
            Room.code == room_code
        ).first()

        if not room:
            return

        questions = db.query(Question).filter(
            Question.room_id == room.id
        ).order_by(Question.id).all()

        for question in questions:
            answers = db.query(Answer).filter(
                Answer.question_id == question.id
            ).all()

            # Активируем вопрос и запускаем таймер
            active_questions[room_code] = {
                "question_id": question.id,
                "deadline": time.monotonic() + question.time_limit
            }

            await manager.broadcast(room_code, {
                "type": "new_question",
                "question": {
                    "id": question.id,
                    "text": question.text,
                    "time_limit": question.time_limit,
                    "answers": [
                        {
                            "id": answer.id,
                            "text": answer.text
                        }
                        for answer in answers
                    ]
                }
            })

            # Ждём окончания времени
            await asyncio.sleep(question.time_limit)
            correct_answer = next(
                (answer for answer in answers if answer.is_correct),
                None
            )
            active_questions.pop(room_code, None)
            await manager.broadcast(room_code, {
                "type": "question_finished",
                "question_id": question.id,
                "correct_answer_id": correct_answer.id if correct_answer else None
            })

        # Завершаем игру
        room.is_active = False
        db.commit()

        await manager.broadcast(room_code, {
            "type": "game_finished"
        })

    except Exception as error:
        print("Quiz error:", error)

    finally:
        active_questions.pop(room_code, None)
        active_quizzes.discard(room_code)
        db.close()


# ЗАПУСК АВТОМАТИЧЕСКОЙ ВИКТОРИНЫ
@router.post("/{room_code}/run")
async def start_automatic_quiz(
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

    if not room.is_active:
        raise HTTPException(400, "Room is closed")

    if room_code in active_quizzes:
        raise HTTPException(400, "Quiz is already running")

    questions_count = db.query(Question).filter(
        Question.room_id == room.id
    ).count()

    if questions_count == 0:
        raise HTTPException(400, "No questions in room")

    active_quizzes.add(room_code)

    asyncio.create_task(run_quiz(room_code))

    return {
        "message": "Automatic quiz started!",
        "room_code": room_code
    }