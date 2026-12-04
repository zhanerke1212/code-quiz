from sqlalchemy import Column, Integer, String, ForeignKey
from app.database import Base
class Player(Base):
    __tablename__ = "players"
    id = Column(Integer, primary_key=True, index=True)
    nickname = Column(String, nullable=False)
    score = Column(Integer, default=0)
    room_id = Column(
        Integer,
        ForeignKey("rooms.id"),
        nullable=False
    )