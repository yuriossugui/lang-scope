"""Tests for the LLM response normalization layer."""

from types import SimpleNamespace

from app.services.llm_response import extract_answer_text


def test_plain_string():
    assert extract_answer_text("Saldo: 1000 reais.") == "Saldo: 1000 reais."


def test_block_content_from_gemini():
    message = SimpleNamespace(
        content=[
            {
                "type": "text",
                "text": "Com base no contexto, não há dados suficientes.",
                "extras": {"signature": "abc123"},
            }
        ],
        additional_kwargs={},
        response_metadata={"finish_reason": "STOP"},
        usage_metadata={"total_tokens": 1071},
    )
    assert extract_answer_text(message) == "Com base no contexto, não há dados suficientes."


def test_multiple_text_blocks_ignore_other_types():
    message = SimpleNamespace(
        content=[
            {"type": "text", "text": "Primeira parte."},
            {"type": "reasoning", "text": "raciocínio interno"},
            {"type": "text", "text": "Segunda parte."},
        ]
    )
    assert extract_answer_text(message) == "Primeira parte.\nSegunda parte."


def test_dict_with_content_list():
    payload = {"content": [{"type": "text", "text": "Resposta em dict."}]}
    assert extract_answer_text(payload) == "Resposta em dict."


def test_no_text_returns_empty():
    message = SimpleNamespace(content=[{"type": "reasoning", "text": "interno"}])
    assert extract_answer_text(message) == ""
