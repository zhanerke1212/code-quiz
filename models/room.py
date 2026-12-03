from sqlalchemy import Column, Integer, String, Boolean
from app.database import Base
class Room(Base):
    __tablename__ = "rooms"
    id = Column(Integer, primary_key=True, index=True)
    code = Column(String, unique=True, index=True)
    is_active = Column(Boolean, default=True)
    is_started = Column(Boolean, default=False)