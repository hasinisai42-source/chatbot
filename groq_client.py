"""
Groq API client with streaming, retry logic, and context injection.
Supports any OpenAI-compatible endpoint.
"""
import os
import json
import time
import base64
import logging
from groq import Groq

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def get_client(api_key=None, api_endpoint=None):
    """Create a Groq client with optional custom endpoint."""
    key = api_key or os.getenv("GROQ_API_KEY", "")
    if not key:
        raise ValueError("No API key provided")

    kwargs = {"api_key": key}
    if api_endpoint and "groq.com" not in api_endpoint:
        kwargs["base_url"] = api_endpoint

    return Groq(**kwargs)


def build_messages(conversation_messages, system_prompt, context="", attachments=None):
    """
    Build the message list for the API call.
    Includes system prompt, context (wiki/search), conversation history, and attachments.
    """
    messages = []

    # System message with optional context
    sys_content = system_prompt or "You are a helpful AI assistant."
    if context:
        sys_content += f"\n\n---\n\n{context}\n\nUse the above information to answer the user's question accurately. Always cite the sources provided."

    messages.append({"role": "system", "content": sys_content})

    # Conversation history
    for msg in conversation_messages:
        role = msg.get("role", "user")
        content = msg.get("content", "")

        # Handle image attachments for the last user message
        if role == "user" and msg.get("attachments"):
            content_parts = [{"type": "text", "text": content}]
            for att in msg["attachments"]:
                if att.get("type") == "image" and att.get("base64"):
                    content_parts.append({
                        "type": "image_url",
                        "image_url": {"url": f"data:{att.get('mime', 'image/jpeg')};base64,{att['base64']}"}
                    })
            messages.append({"role": role, "content": content_parts})
        else:
            messages.append({"role": role, "content": content})

    return messages


def stream_chat(
    api_key,
    messages,
    model="llama-3.3-70b-versatile",
    temperature=0.7,
    max_tokens=4096,
    api_endpoint=None,
    max_retries=3
):
    """
    Stream a chat completion from Groq.
    Yields text chunks as they arrive.
    Implements exponential backoff retry.
    """
    client = get_client(api_key, api_endpoint)

    # Determine if any message contains image content (needs vision model)
    has_images = False
    for msg in messages:
        if isinstance(msg.get("content"), list):
            for part in msg["content"]:
                if part.get("type") == "image_url":
                    has_images = True
                    break

    if has_images:
        vision_model = os.getenv("VISION_MODEL", "meta-llama/llama-4-scout-17b-16e-instruct")
        model = vision_model
        logger.info(f"Using vision model: {model}")

    last_error = None
    for attempt in range(max_retries):
        try:
            stream = client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
                stream=True
            )

            for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content

            return  # Success

        except Exception as e:
            last_error = e
            wait = (2 ** attempt) * 0.5  # 0.5s, 1s, 2s
            logger.warning(f"Groq API error (attempt {attempt + 1}/{max_retries}): {e}")
            if attempt < max_retries - 1:
                time.sleep(wait)
            else:
                logger.error(f"Groq API failed after {max_retries} attempts: {e}")
                yield f"\n\n⚠️ **Error**: {str(e)}\n\nPlease check your API key and try again."


def chat_sync(
    api_key,
    messages,
    model="llama-3.3-70b-versatile",
    temperature=0.7,
    max_tokens=4096,
    api_endpoint=None
):
    """
    Non-streaming chat completion. Returns the full response text.
    """
    client = get_client(api_key, api_endpoint)

    try:
        response = client.chat.completions.create(
            model=model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=False
        )
        return response.choices[0].message.content
    except Exception as e:
        logger.error(f"Groq sync chat error: {e}")
        raise


def generate_title(api_key, user_message, api_endpoint=None):
    """Generate a short conversation title from the first user message."""
    try:
        messages = [
            {"role": "system", "content": "Generate a very short title (3-6 words) for a conversation that starts with the following message. Reply with ONLY the title, nothing else."},
            {"role": "user", "content": user_message}
        ]
        title = chat_sync(api_key, messages, model="llama-3.3-70b-versatile",
                          temperature=0.3, max_tokens=20, api_endpoint=api_endpoint)
        # Clean up the title
        title = title.strip().strip('"').strip("'")
        if len(title) > 60:
            title = title[:57] + "..."
        return title or "New Chat"
    except Exception as e:
        logger.error(f"Title generation error: {e}")
        return "New Chat"
