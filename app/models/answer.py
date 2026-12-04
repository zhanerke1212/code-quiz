from sqlalchemy import Column, Integer, String, Boolean, ForeignKey
from app.database import Base
class Answer(Base):
    __tablename__="answers"
    id =Column(Integer, primary_key= True, index=True)
    text= Column(String, nullable=False)
    is_correct =Column(Boolean, default=False)
    question_id =Column(Integer, ForeignKey("questions.id"))