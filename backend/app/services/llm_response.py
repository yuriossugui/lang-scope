"""Normalize LLM responses into clean, human-readable text.

Recent Gemini models (via LangChain) may return ``message.content`` as a list of
content blocks such as ``[{'type': 'text', 'text': '...', 'extras': {...}}]``
instead of a plain string. Returning ``str(message)`` in that case leaks Python
reprs, signatures and metadata to API clients. This module extracts only the
human-facing text.
"""

from typing import Any


def _extract_block_text(block: Any) -> str:
    """Return the human-readable text of a single content block, if any."""
    if isinstance(block, str):
        return block.strip()
    if isinstance(block, dict):
        block_type = str(block.get("type", "")).lower()
        # Ignore reasoning, signatures, tool-use and other non-text blocks.
        if block_type and block_type not in {"text", "output_text"}:
            return ""
        text = block.get("text")
        if isinstance(text, str):
            return text.strip()
        if isinstance(text, (int, float)):
            return str(text)
        return ""
    text = getattr(block, "text", None)
    if isinstance(text, str):
        return text.strip()
    return ""


def extract_answer_text(response: Any) -> str:
    """Extract only human-facing text from a LangChain model response.

    Accepts plain strings, AIMessage-like objects, dicts and lists of content
    blocks. Metadata such as ``extras``, ``response_metadata`` and tool calls is
    ignored.
    """
    if response is None:
        return ""
    if isinstance(response, str):
        return response.strip()

    content = getattr(response, "content", None)
    if content is None and isinstance(response, dict):
        content = response.get("content")
    if content is None:
        content = response

    if isinstance(content, str):
        return content.strip()
    if isinstance(content, (list, tuple)):
        parts = [text for block in content if (text := _extract_block_text(block))]
        return "\n".join(parts).strip()
    return _extract_block_text(content)
