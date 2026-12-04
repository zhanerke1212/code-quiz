from pydantic import BaseModel
from typing import List
class AnswerCreate(BaseModel):
    text: str
    is_correct: bool
class QuestionCreate(BaseModel):
    text: str
    time_limit: int = 20
    answers: List[AnswerCreate]