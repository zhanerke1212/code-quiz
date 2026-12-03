from sqlalchemy import Column, Integer, String
from app.database import Base
class Question(Base):
    __tablename__ ="questions"
    id = Column(Integer, primary_key =True, index =True)
    text = Column(String, nullable=False)
    time_limit =Column(Integer, default=20)
    room_id= Column(Integer, nullable= False)
    