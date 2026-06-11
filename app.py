"""
Flask application — API routes for the AI Chatbot.
"""
import os
import json
import logging
import threading
from flask import Flask, request, jsonify, send_from_directory, Response, stream_with_context
from dotenv import load_dotenv

import database as db
import groq_client
import wiki_helper
import web_search
import file_processor
from cache_manager import wiki_cache, search_cache

load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__, static_folder="static", static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024  # 25 MB


@app.after_request
def add_headers(response):
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    return response


# ── Helpers ─────────────────────────────────────────────────────

def get_api_key():
    """Get API key from request header, settings DB, or env."""
    key = request.headers.get("X-API-Key", "").strip()
    if not key:
        key = db.get_setting("api_key")
    if not key:
        key = os.getenv("GROQ_API_KEY", "")
    return key


def get_model_settings():
    """Get current model configuration."""
    settings = db.get_settings()
    return {
        "model": settings.get("model", os.getenv("DEFAULT_MODEL", "llama-3.3-70b-versatile")),
        "temperature": float(settings.get("temperature", "0.7")),
        "max_tokens": int(settings.get("max_tokens", "4096")),
        "system_prompt": settings.get("system_prompt", "You are a helpful, accurate, and knowledgeable AI assistant. Answer questions clearly and cite sources when available. If you're unsure about something, clearly state your limitations instead of guessing."),
        "api_endpoint": settings.get("api_endpoint", ""),
    }


# ── Static Files ───────────────────────────────────────────────

@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


# ── Conversations API ──────────────────────────────────────────

@app.route("/api/conversations", methods=["GET"])
def list_conversations():
    convs = db.get_conversations()
    return jsonify(convs)


@app.route("/api/conversations", methods=["POST"])
def create_conversation():
    data = request.get_json(silent=True) or {}
    title = data.get("title", "New Chat")
    conv_id = db.create_conversation(title)
    db.log_event("conversation_created", {"conversation_id": conv_id})
    return jsonify({"id": conv_id, "title": title}), 201


@app.route("/api/conversations/<conv_id>", methods=["GET"])
def get_conversation(conv_id):
    conv = db.get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "Conversation not found"}), 404
    return jsonify(conv)


@app.route("/api/conversations/<conv_id>", methods=["PUT"])
def update_conversation(conv_id):
    data = request.get_json(silent=True) or {}
    db.update_conversation(
        conv_id,
        title=data.get("title"),
        is_pinned=data.get("is_pinned")
    )
    return jsonify({"success": True})


@app.route("/api/conversations/<conv_id>", methods=["DELETE"])
def delete_conversation(conv_id):
    db.delete_conversation(conv_id)
    db.log_event("conversation_deleted", {"conversation_id": conv_id})
    return jsonify({"success": True})


@app.route("/api/conversations/clear", methods=["POST"])
def clear_conversations():
    db.clear_all_data()
    db.log_event("database_cleared")
    return jsonify({"success": True})



# ── Chat API (Streaming SSE) ──────────────────────────────────

@app.route("/api/chat", methods=["POST"])
def chat():
    api_key = get_api_key()
    if not api_key:
        return jsonify({"error": "No API key configured. Add it in Settings or .env file."}), 401

    data = request.get_json(silent=True) or {}
    user_message = data.get("message", "").strip()
    conv_id = data.get("conversation_id")
    attachments = data.get("attachments", [])

    if not user_message and not attachments:
        return jsonify({"error": "Empty message"}), 400

    # Create conversation if needed
    if not conv_id:
        conv_id = db.create_conversation("New Chat")

    # Save user message
    db.add_message(conv_id, "user", user_message, attachments=attachments)
    db.log_event("message_sent", {"conversation_id": conv_id, "length": len(user_message)})

    # Get conversation history
    conv = db.get_conversation(conv_id)
    history = conv["messages"] if conv else []

    # Get model settings
    config = get_model_settings()

    # Gather context from Wikipedia and web search
    context_parts = []
    sources = []

    # Wikipedia knowledge
    wiki_articles = wiki_helper.get_knowledge(user_message, max_articles=2)
    if wiki_articles:
        context_parts.append(wiki_helper.format_knowledge_context(wiki_articles))
        for a in wiki_articles:
            sources.append({"title": a["title"], "url": a["page_url"], "type": "wikipedia"})

    # Web search for current/live info
    if web_search.needs_web_search(user_message) or not wiki_articles:
        search_results = web_search.search_web(user_message, max_results=3)
        if search_results:
            context_parts.append(web_search.format_search_context(search_results))
            for r in search_results:
                sources.append({"title": r["title"], "url": r["url"], "type": "web"})

    context = "\n\n".join(context_parts)

    # Build messages for API
    api_messages = groq_client.build_messages(
        history, config["system_prompt"], context, attachments
    )

    # Stream response via SSE
    def generate():
        full_response = []
        try:
            for chunk in groq_client.stream_chat(
                api_key=api_key,
                messages=api_messages,
                model=config["model"],
                temperature=config["temperature"],
                max_tokens=config["max_tokens"],
                api_endpoint=config["api_endpoint"] or None
            ):
                full_response.append(chunk)
                yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"

            # Send sources
            if sources:
                yield f"data: {json.dumps({'type': 'sources', 'sources': sources})}\n\n"

            # Save assistant message
            response_text = "".join(full_response)
            db.add_message(conv_id, "assistant", response_text, sources=sources)
            db.log_event("response_generated", {
                "conversation_id": conv_id,
                "length": len(response_text),
                "model": config["model"]
            })

            # Auto-generate title for first message
            if len(history) <= 1:
                try:
                    title = groq_client.generate_title(api_key, user_message, config["api_endpoint"] or None)
                    db.update_conversation(conv_id, title=title)
                    yield f"data: {json.dumps({'type': 'title', 'title': title, 'conversation_id': conv_id})}\n\n"
                except Exception:
                    pass

            yield f"data: {json.dumps({'type': 'done', 'conversation_id': conv_id})}\n\n"

        except Exception as e:
            logger.error(f"Streaming error: {e}")
            db.log_event("error", {"error": str(e), "conversation_id": conv_id})
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive"
        }
    )


# ── Regenerate ─────────────────────────────────────────────────

@app.route("/api/chat/regenerate", methods=["POST"])
def regenerate():
    api_key = get_api_key()
    if not api_key:
        return jsonify({"error": "No API key configured."}), 401

    data = request.get_json(silent=True) or {}
    conv_id = data.get("conversation_id")
    if not conv_id:
        return jsonify({"error": "No conversation_id provided"}), 400

    # Delete last assistant message
    db.delete_last_assistant_message(conv_id)

    # Get updated history
    conv = db.get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "Conversation not found"}), 404

    history = conv["messages"]
    if not history:
        return jsonify({"error": "No messages to regenerate from"}), 400

    # Find the last user message for context
    last_user_msg = ""
    for msg in reversed(history):
        if msg["role"] == "user":
            last_user_msg = msg["content"]
            break

    config = get_model_settings()

    # Gather context again
    context_parts = []
    sources = []

    wiki_articles = wiki_helper.get_knowledge(last_user_msg, max_articles=2)
    if wiki_articles:
        context_parts.append(wiki_helper.format_knowledge_context(wiki_articles))
        for a in wiki_articles:
            sources.append({"title": a["title"], "url": a["page_url"], "type": "wikipedia"})

    if web_search.needs_web_search(last_user_msg) or not wiki_articles:
        search_results = web_search.search_web(last_user_msg, max_results=3)
        if search_results:
            context_parts.append(web_search.format_search_context(search_results))
            for r in search_results:
                sources.append({"title": r["title"], "url": r["url"], "type": "web"})

    context = "\n\n".join(context_parts)
    api_messages = groq_client.build_messages(history, config["system_prompt"], context)

    def generate():
        full_response = []
        try:
            for chunk in groq_client.stream_chat(
                api_key=api_key,
                messages=api_messages,
                model=config["model"],
                temperature=config["temperature"],
                max_tokens=config["max_tokens"],
                api_endpoint=config["api_endpoint"] or None
            ):
                full_response.append(chunk)
                yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"

            if sources:
                yield f"data: {json.dumps({'type': 'sources', 'sources': sources})}\n\n"

            response_text = "".join(full_response)
            db.add_message(conv_id, "assistant", response_text, sources=sources)

            yield f"data: {json.dumps({'type': 'done', 'conversation_id': conv_id})}\n\n"

        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    )


# ── File Upload ────────────────────────────────────────────────

@app.route("/api/upload", methods=["POST"])
def upload_file():
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400

    f = request.files["file"]
    if not f.filename:
        return jsonify({"error": "No filename"}), 400

    file_bytes = f.read()
    valid, msg = file_processor.validate_file(f.filename, file_bytes)
    if not valid:
        return jsonify({"error": msg}), 400

    result = {"filename": f.filename, "size": len(file_bytes)}

    if file_processor.is_image(f.filename):
        b64, mime = file_processor.process_image(file_bytes)
        if b64:
            result["type"] = "image"
            result["base64"] = b64
            result["mime"] = mime
        else:
            return jsonify({"error": "Failed to process image"}), 500
    else:
        text = file_processor.extract_text(f.filename, file_bytes)
        result["type"] = "document"
        result["text"] = text
        result["preview"] = text[:500] if text else ""

    file_processor.save_upload(f.filename, file_bytes)
    db.log_event("file_uploaded", {"filename": f.filename, "size": len(file_bytes)})

    return jsonify(result)


# ── Settings API ───────────────────────────────────────────────

@app.route("/api/settings", methods=["GET"])
def get_settings():
    settings = db.get_settings()
    # Mask API key for security
    if settings.get("api_key"):
        key = settings["api_key"]
        settings["api_key_masked"] = key[:8] + "..." + key[-4:] if len(key) > 12 else "***"
    else:
        settings["api_key_masked"] = ""
    return jsonify(settings)


@app.route("/api/settings", methods=["PUT"])
def update_settings():
    data = request.get_json(silent=True) or {}
    # Don't save empty api_key (would overwrite existing)
    if "api_key" in data and not data["api_key"].strip():
        del data["api_key"]
    db.update_settings(data)
    db.log_event("settings_updated", {"keys": list(data.keys())})
    return jsonify({"success": True})


# ── Search APIs ────────────────────────────────────────────────

@app.route("/api/wiki", methods=["GET"])
def wiki_search():
    query = request.args.get("q", "").strip()
    if not query:
        return jsonify({"error": "No query provided"}), 400

    articles = wiki_helper.get_knowledge(query, max_articles=3)
    return jsonify({"query": query, "articles": articles})


@app.route("/api/search", methods=["GET"])
def web_search_api():
    query = request.args.get("q", "").strip()
    if not query:
        return jsonify({"error": "No query provided"}), 400

    results = web_search.search_web(query, max_results=5)
    return jsonify({"query": query, "results": results})


# ── Analytics API ──────────────────────────────────────────────

@app.route("/api/analytics", methods=["GET"])
def analytics():
    days = request.args.get("days", 30, type=int)
    data = db.get_analytics(days)
    cache_stats = {
        "wiki_cache": wiki_cache.stats(),
        "search_cache": search_cache.stats()
    }
    data["cache"] = cache_stats
    return jsonify(data)


# ── Error Handlers ─────────────────────────────────────────────

@app.errorhandler(404)
def not_found(e):
    return jsonify({"error": "Not found"}), 404


@app.errorhandler(413)
def too_large(e):
    return jsonify({"error": "File too large. Maximum 25 MB."}), 413


@app.errorhandler(500)
def server_error(e):
    return jsonify({"error": "Internal server error"}), 500


# ── Entry Point ────────────────────────────────────────────────

if __name__ == "__main__":
    logger.info(f"Default model: {os.getenv('DEFAULT_MODEL', 'llama-3.3-70b-versatile')}")
    logger.info(f"Vision model: {os.getenv('VISION_MODEL', 'meta-llama/llama-4-scout-17b-16e-instruct')}")
    logger.info(f"API key loaded: {bool(os.getenv('GROQ_API_KEY'))}")
    app.run(host="0.0.0.0", port=5000, debug=False, threaded=True)
