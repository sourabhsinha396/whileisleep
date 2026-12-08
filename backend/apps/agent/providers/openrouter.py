"""OpenRouter: one key for many providers' models. OpenAI-style chat completions with tools.

Docs: https://openrouter.ai/docs/api-reference/chat-completion
"""

from decimal import Decimal, InvalidOperation

from . import base

NAME = "OpenRouter"
KEYS_URL = "https://openrouter.ai/keys"
BASE_URL = "https://openrouter.ai/api/v1"
# Less than the others get: OpenRouter refuses a call whose whole allowance the balance
# can't cover.
MAX_TOKENS = 4000
# The models the picker offers, out of hundreds: the current cheap and mid-priced ones that
# call tools well, and one high-end model each from OpenAI, Anthropic and Google. At most 20.
# Cheapest tier first. One that OpenRouter drops leaves the picker by itself; any other model
# can still be typed. Reviewed 2026-11-24.
RECOMMENDED = {
    "openai/gpt-6-luna": "low",
    "anthropic/claude-haiku-5.5": "low",
    "google/gemini-3.5-flash-lite": "low",
    "deepseek/deepseek-v4.1-flash": "low",
    "qwen/qwen3.8-flash": "low",
    "z-ai/glm-5.3-flash": "low",
    "mistralai/mistral-small-2603": "low",
    "minimax/minimax-m3.1-flash": "low",
    "xiaomi/mimo-v2.6-flash": "low",
    "openai/gpt-6.1-terra": "mid",
    "openai/gpt-6.2-sol": "mid",
    "anthropic/claude-sonnet-5.5": "mid",
    "google/gemini-3.8-flash": "mid",
    "google/gemini-4-hydrogen": "mid",
    "x-ai/grok-4.7": "mid",
    "qwen/qwen4-max": "mid",
    "mistralai/mistral-large-4-0": "mid",
    "openai/gpt-6.2-astra": "high",
    "anthropic/claude-opus-5.5": "high",
    "google/gemini-4-neon": "high",
}
# What it knows in a message; the rest is there for the other providers.
FIELDS = ("role", "content", "tool_calls", "tool_call_id")
# Makers whose models cache only the part of the prompt marked for it. The others cache by
# themselves.
MARKED_CACHE = ("anthropic/", "google/")


def _call(method: str, path: str, api_key: str, **kwargs) -> dict:
    headers = {"X-OpenRouter-Title": "whileisleep"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    return base.call(NAME, method, BASE_URL + path, headers, **kwargs)


def _usage(data: dict) -> dict:
    usage = base.as_dict(data.get("usage"))
    try:
        cost = Decimal(str(usage["cost"])) if usage.get("cost") is not None else None
    except (InvalidOperation, ValueError):
        cost = None
    return {
        "input_tokens": base.count(usage.get("prompt_tokens")),
        "cached_tokens": base.count(base.as_dict(usage.get("prompt_tokens_details")).get("cached_tokens")),
        "output_tokens": base.count(usage.get("completion_tokens")),
        "cost": cost,
    }


def _system(message: dict, model: str) -> dict:
    """The shared start of the prompt marked for caching, where the model needs that."""
    text, shared = message.get("content", ""), message.get("cached") or 0
    if not model.startswith(MARKED_CACHE) or not text[:shared].strip():
        return {"role": "system", "content": text}
    blocks = [{"type": "text", "text": text[:shared], "cache_control": {"type": "ephemeral"}}]
    if text[shared:].strip():
        blocks.append({"type": "text", "text": text[shared:]})
    return {"role": "system", "content": blocks}


def _message(message: dict, model: str) -> dict:
    if message.get("role") == "system":
        return _system(message, model)
    if message.get("native"):
        # Reasoning details included, so the model continues from them.
        return message["native"]
    sent = {key: message[key] for key in FIELDS if message.get(key) is not None}
    if message.get("images"):
        shown = [{"type": "image_url", "image_url": {"url": base.data_url(image)}} for image in message["images"]]
        sent["content"] = [{"type": "text", "text": message["content"]}, *shown]
    return sent


def complete(
    api_key: str, model: str, messages: list[dict], tools: list[dict], timeout: float = base.TIMEOUT_SECONDS
) -> base.Completion:
    body = {
        "model": model,
        "messages": [_message(message, model) for message in messages],
        "tools": tools,
        "tool_choice": "auto",
        "max_tokens": MAX_TOKENS,
        # Ask for token counts and cost in the response.
        "usage": {"include": True},
    }
    data = _call("POST", "/chat/completions", api_key, timeout=timeout, json=body)
    if data.get("error"):
        # The model's own provider failed after OpenRouter had answered 200.
        error = base.as_dict(data["error"])
        status = error.get("code") if isinstance(error.get("code"), int) else None
        raise base.ProviderError(f"{NAME}: {error.get('message') or 'Unknown error'}", status)
    try:
        message = data["choices"][0]["message"]
        native = {key: value for key, value in message.items() if value is not None}
    except (KeyError, IndexError, TypeError, AttributeError) as error:
        raise base.ProviderError(f"{NAME} sent no message.") from error
    return base.Completion(message=message, native=native, **_usage(data))


def check_key(api_key: str) -> dict:
    """What OpenRouter says about the key: its label, usage and remaining limit."""
    data = base.as_dict(_call("GET", "/key", api_key).get("data"))
    return {
        "label": data.get("label") or "",
        "usage": data.get("usage"),
        "limit_remaining": data.get("limit_remaining"),
    }


def list_models(api_key: str = "") -> list[dict]:
    """Every model that takes tools, the recommended ones first. The list is public, so this
    works without a key."""
    models = []
    for row in base.as_list(_call("GET", "/models", api_key).get("data")):
        if not row.get("id"):
            continue
        params = row.get("supported_parameters")
        # Skip models known not to take tools; keep those that don't say.
        if isinstance(params, list) and "tools" not in params:
            continue
        models.append({"id": row["id"], "name": row.get("name") or row.get("display_name") or row["id"]})
    return base.shortlist(sorted(models, key=lambda m: m["id"]), RECOMMENDED)
