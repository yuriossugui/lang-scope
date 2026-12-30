"""Tests for bank statement transaction parsing."""

from app.services.statement_parser import parse_statement_chunks


def test_ofx_regex_fallback_chunks():
    chunks = [
        {
            "content": "Transação 6b14d798-fa87-4c3e-8709-711dec4ace55: 20261206000000[-3:BRT]  -498.70 DEBIT",
            "metadata": {"record": "6b14d798-fa87-4c3e-8709-711dec4ace55"},
        },
        {
            "content": "Transação 6b0eee1a-3087-4104-abfa-ad6613a1d85e: 20261201000000[-3:BRT]  2000.00 CREDIT",
            "metadata": {"record": "6b0eee1a-3087-4104-abfa-ad6613a1d85e"},
        },
    ]
    result = parse_statement_chunks(chunks)
    assert len(result) == 2
    assert result[0]["date"] == "2026-12-01"
    assert result[0]["type"] == "CRÉDITO"
    assert result[0]["amount"] == 2000.0
    assert result[0]["signed_amount"] == 2000.0
    assert result[1]["date"] == "2026-12-06"
    assert result[1]["type"] == "DÉBITO"
    assert result[1]["amount"] == 498.70
    assert result[1]["signed_amount"] == -498.70


def test_csv_style_line_with_description():
    chunks = [
        {"content": "2024-01-12 | Transferencia recebida | 2000.00", "metadata": {}},
        {"content": "2024-01-13 | Mercado | -15,90", "metadata": {}},
    ]
    result = parse_statement_chunks(chunks)
    assert result[0]["description"] == "Transferencia recebida"
    assert result[0]["type"] == "CRÉDITO"
    assert result[1]["description"] == "Mercado"
    assert result[1]["amount"] == 15.90
    assert result[1]["type"] == "DÉBITO"


def test_ignore_lines_without_amount():
    assert parse_statement_chunks([{"content": "Cabeçalho do extrato", "metadata": {}}]) == []
