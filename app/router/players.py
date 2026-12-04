from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.room import Room
from app.models.player import Player
router = APIRouter(
    prefix="/players",
    tags=["Players"]
)
@router.post("/join/{room_code}")
def join_room(
    room_code: str,
    nickname: str,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()
    if not room:
        raise HTTPException(
            status_code=404,
            detail="Room not found"
        )
    if not room.is_active or room.is_started:
        raise HTTPException(
            status_code=400,
            detail="Room is closed"
        )
    player = Player(
        nickname=nickname,
        room_id=room.id
    )
    db.add(player)
    db.commit()
    db.refresh(player)
    return {
        "message": "Successfully joined!",
        "player_id": player.id,
        "nickname": player.nickname,
        "room_id": room.id
    }
@router.get("/room/{room_code}")
def get_room_players(
    room_code: str,
    db: Session = Depends(get_db)
):
    room = db.query(Room).filter(
        Room.code == room_code
    ).first()
    if not room:
        raise HTTPException(
            status_code=404,
            detail="Room not found"
        )
    players = db.query(Player).filter(
        Player.room_id == room.id
    ).all()
    return {
        "room_id": room.id,
        "players": [
            {
                "id": player.id,
                "nickname": player.nickname,
                "score": player.score
            }
            for player in players
        ]
    }