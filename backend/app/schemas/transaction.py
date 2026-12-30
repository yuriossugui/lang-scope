"""Schemas for structured statement transactions."""

from typing import List, Optional

from pydantic import BaseModel


class TransactionItem(BaseModel):
    transaction_id: str
    date: Optional[str] = None
    description: str
    amount: float
    type: str
    signed_amount: float
    reference: Optional[str] = None
    chunk_id: Optional[str] = None


class StatementTransactionsResponse(BaseModel):
    document_id: str
    original_filename: str
    file_format: str
    imported_at: str
    chunk_count: int
    metadata: dict
    transactions: List[TransactionItem]
