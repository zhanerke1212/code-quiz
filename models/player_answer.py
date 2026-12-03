from sqlalchemy import Column, Integer, ForeignKey
from app.database import Base
class PlayerAnswer(Base):
    __tablename__ ="player_answers"
    id =Column(Integer, primary_key =True, index=True)
    player_id=Column(Integer, ForeignKey("players.id"))
    question_id=Column(Integer, ForeignKey("questions.id"))
    answer_id = Column(Integer, ForeignKey("answers.id"))
    points =Column(Integer, default=0)