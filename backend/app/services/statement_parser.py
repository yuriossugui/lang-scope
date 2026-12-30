"""Parse bank statement chunks into structured transactions.

Statement chunks are produced by the OFX/CSV/PDF extractors. For OFX records the
shape is typically::

    Transação <fitid>: 20261206000000[-3:BRT]  -498.70 DEBIT

Other formats may look like ``2024-01-12 | Transferencia recebida | 2000.00``.
"""

import re
from typing import Any, Dict, List, Optional

_AMOUNT_RE = re.compile(
    r"(?<![\w.]) ([+-]?\d{1,3}(?:\.\d{3})*[.,]\d{2} | [+-]?\d+[.,]\d{2}) (?![\w])",
    re.VERBOSE,
)
_DATE_RE = re.compile(
    r"(\d{8})(?:\d{6})?(?:\[[^\]]*\])? | (\d{4}[-/]\d{2}[-/]\d{2})",
    re.VERBOSE,
)
_TYPE_RE = re.compile(
    r"\b(?:DEBITO|D[ÉE]BITO|DEBIT|CREDITO|CR[ÉE]DITO|CREDIT)\b",
    re.IGNORECASE,
)
_ID_RE = re.compile(r"^Transa[çc][ãa]o\s+(\S+?)\s*:\s*", re.IGNORECASE)


def _parse_amount(raw: str) -> Optional[float]:
    raw = raw.strip().replace(" ", "")
    sign = -1.0 if raw.startswith("-") else 1.0
    raw = raw.lstrip("+-")
    if "," in raw and "." in raw:
        dec = "," if raw.rfind(",") > raw.rfind(".") else "."
        thou = "." if dec == "," else ","
        raw = raw.replace(thou, "").replace(dec, ".")
    elif "," in raw:
        raw = raw.replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(?:\.\d{3})+", raw):
        raw = raw.replace(".", "")
    try:
        return sign * float(raw)
    except ValueError:
        return None


def _parse_date(raw: str) -> Optional[str]:
    match = _DATE_RE.search(raw)
    if not match:
        return None
    compact = match.group(1)
    if compact:
        return f"{compact[:4]}-{compact[4:6]}-{compact[6:8]}"
    return match.group(2).replace("/", "-")


def _parse_type(raw: str, signed_amount: float) -> str:
    match = _TYPE_RE.search(raw)
    if match:
        token = match.group(0).upper()
        return "DÉBITO" if token.startswith(("DEBIT", "DÉBIT")) else "CRÉDITO"
    return "DÉBITO" if signed_amount < 0 else "CRÉDITO"


def parse_statement_chunks(chunks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Return structured transactions parsed from vector store chunk records."""
    transactions: List[Dict[str, Any]] = []
    for position, chunk in enumerate(chunks, start=1):
        content = (chunk.get("content") or "").strip()
        metadata = chunk.get("metadata") or {}
        if not content:
            continue

        amount_match = _AMOUNT_RE.search(content)
        if not amount_match:
            continue
        signed_amount = _parse_amount(amount_match.group(1))
        if signed_amount is None:
            continue

        id_match = _ID_RE.match(content)
        record_id = (
            metadata.get("record")
            or metadata.get("chunk_id")
            or (id_match.group(1) if id_match else None)
            or f"linha-{position}"
        )

        date = _parse_date(content)
        kind = _parse_type(content, signed_amount)

        # Description is whatever sits between the date and the amount.
        desc_start = 0
        date_match = _DATE_RE.search(content)
        if date_match:
            desc_start = date_match.end()
        desc_end = amount_match.start()
        description = content[desc_start:desc_end].strip(" :|-–\t")
        if not description:
            description = f"Transação {str(record_id)[:8]}"

        transactions.append(
            {
                "transaction_id": str(record_id),
                "date": date,
                "description": description,
                "amount": round(abs(signed_amount), 2),
                "type": kind,
                "signed_amount": round(signed_amount, 2),
                "reference": metadata.get("record") or date,
                "chunk_id": metadata.get("chunk_id"),
            }
        )

    transactions.sort(key=lambda t: (t["date"] or "", t["transaction_id"]))
    return transactions
