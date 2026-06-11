"""
SQLite database layer for chat history, settings, and analytics.
"""
import sqlite3
import json
import uuid
import os
import logging
from datetime import datetime

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

DB_PATH = os.path.join(os.path.dirname(__file__), "chatbot.db")


def get_connection():
    """Get a database connection with row factory."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db():
    """Initialize the database schema."""
    conn = get_connection()
    try:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT 'New Chat',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                is_pinned BOOLEAN DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                sources TEXT DEFAULT '[]',
                attachments TEXT DEFAULT '[]',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS analytics (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_type TEXT NOT NULL,
                metadata TEXT DEFAULT '{}',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS idx_messages_conversation
                ON messages(conversation_id, created_at);

            CREATE INDEX IF NOT EXISTS idx_analytics_type
                ON analytics(event_type, created_at);
        """)
        conn.commit()
        logger.info("Database initialized successfully.")
    except Exception as e:
        logger.error(f"Database initialization error: {e}")
        raise
    finally:
        conn.close()


# ── Conversations ──────────────────────────────────────────────

def create_conversation(title="New Chat"):
    """Create a new conversation and return its ID."""
    conv_id = str(uuid.uuid4())
    conn = get_connection()
    try:
        conn.execute(
            "INSERT INTO conversations (id, title) VALUES (?, ?)",
            (conv_id, title)
        )
        conn.commit()
        return conv_id
    finally:
        conn.close()


def get_conversations():
    """Get all conversations ordered by most recent."""
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM conversations ORDER BY is_pinned DESC, updated_at DESC"
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_conversation(conv_id):
    """Get a single conversation with its messages."""
    conn = get_connection()
    try:
        conv = conn.execute(
            "SELECT * FROM conversations WHERE id = ?", (conv_id,)
        ).fetchone()
        if not conv:
            return None

        messages = conn.execute(
            "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at",
            (conv_id,)
        ).fetchall()

        result = dict(conv)
        result["messages"] = []
        for m in messages:
            msg = dict(m)
            msg["sources"] = json.loads(msg.get("sources") or "[]")
            msg["attachments"] = json.loads(msg.get("attachments") or "[]")
            result["messages"].append(msg)
        return result
    finally:
        conn.close()


def update_conversation(conv_id, title=None, is_pinned=None):
    """Update conversation title or pinned status."""
    conn = get_connection()
    try:
        if title is not None:
            conn.execute(
                "UPDATE conversations SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (title, conv_id)
            )
        if is_pinned is not None:
            conn.execute(
                "UPDATE conversations SET is_pinned = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (int(is_pinned), conv_id)
            )
        conn.commit()
    finally:
        conn.close()


def delete_conversation(conv_id):
    """Delete a conversation and its messages."""
    conn = get_connection()
    try:
        conn.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
        conn.commit()
    finally:
        conn.close()


def clear_all_data():
    """Clear all conversations, messages, settings, and analytics."""
    conn = get_connection()
    try:
        conn.execute("DELETE FROM messages")
        conn.execute("DELETE FROM conversations")
        conn.execute("DELETE FROM settings")
        conn.execute("DELETE FROM analytics")
        conn.commit()
        logger.info("All user data cleared from database.")
    except Exception as e:
        logger.error(f"Error clearing user data: {e}")
        raise
    finally:
        conn.close()



# ── Messages ───────────────────────────────────────────────────

def add_message(conversation_id, role, content, sources=None, attachments=None):
    """Add a message to a conversation."""
    msg_id = str(uuid.uuid4())
    conn = get_connection()
    try:
        conn.execute(
            """INSERT INTO messages (id, conversation_id, role, content, sources, attachments)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                msg_id,
                conversation_id,
                role,
                content,
                json.dumps(sources or []),
                json.dumps(attachments or [])
            )
        )
        conn.execute(
            "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (conversation_id,)
        )
        conn.commit()
        return msg_id
    finally:
        conn.close()


def get_messages(conversation_id, limit=50):
    """Get messages for a conversation."""
    conn = get_connection()
    try:
        rows = conn.execute(
            """SELECT * FROM messages WHERE conversation_id = ?
               ORDER BY created_at LIMIT ?""",
            (conversation_id, limit)
        ).fetchall()
        result = []
        for m in rows:
            msg = dict(m)
            msg["sources"] = json.loads(msg.get("sources") or "[]")
            msg["attachments"] = json.loads(msg.get("attachments") or "[]")
            result.append(msg)
        return result
    finally:
        conn.close()


def delete_last_assistant_message(conversation_id):
    """Delete the last assistant message (for regeneration)."""
    conn = get_connection()
    try:
        row = conn.execute(
            """SELECT id FROM messages
               WHERE conversation_id = ? AND role = 'assistant'
               ORDER BY created_at DESC LIMIT 1""",
            (conversation_id,)
        ).fetchone()
        if row:
            conn.execute("DELETE FROM messages WHERE id = ?", (row["id"],))
            conn.commit()
            return True
        return False
    finally:
        conn.close()


# ── Settings ───────────────────────────────────────────────────

DEFAULT_SETTINGS = {
    "api_key": "",
    "api_endpoint": "https://api.groq.com/openai/v1",
    "model": "llama-3.3-70b-versatile",
    "vision_model": "meta-llama/llama-4-scout-17b-16e-instruct",
    "temperature": "0.7",
    "max_tokens": "4096",
    "system_prompt": "You are a helpful, accurate, and knowledgeable AI assistant. Answer questions clearly and cite sources when available. If you're unsure about something, clearly state your limitations instead of guessing.",
    "theme": "dark",
    "voice_enabled": "false",
    "voice_name": "",
    "tts_enabled": "false",
}


def get_settings():
    """Get all settings with defaults."""
    conn = get_connection()
    try:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
        settings = dict(DEFAULT_SETTINGS)
        for r in rows:
            settings[r["key"]] = r["value"]
        return settings
    finally:
        conn.close()


def update_settings(updates: dict):
    """Update multiple settings."""
    conn = get_connection()
    try:
        for key, value in updates.items():
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                (key, str(value))
            )
        conn.commit()
    finally:
        conn.close()


def get_setting(key):
    """Get a single setting value."""
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT value FROM settings WHERE key = ?", (key,)
        ).fetchone()
        return row["value"] if row else DEFAULT_SETTINGS.get(key, "")
    finally:
        conn.close()


# ── Analytics ──────────────────────────────────────────────────

def log_event(event_type, metadata=None):
    """Log an analytics event."""
    conn = get_connection()
    try:
        conn.execute(
            "INSERT INTO analytics (event_type, metadata) VALUES (?, ?)",
            (event_type, json.dumps(metadata or {}))
        )
        conn.commit()
    except Exception as e:
        logger.error(f"Analytics logging error: {e}")
    finally:
        conn.close()


def get_analytics(days=30):
    """Get analytics summary."""
    conn = get_connection()
    try:
        total_messages = conn.execute(
            "SELECT COUNT(*) as count FROM messages"
        ).fetchone()["count"]

        total_conversations = conn.execute(
            "SELECT COUNT(*) as count FROM conversations"
        ).fetchone()["count"]

        events = conn.execute(
            """SELECT event_type, COUNT(*) as count
               FROM analytics
               WHERE created_at >= datetime('now', ? || ' days')
               GROUP BY event_type""",
            (f"-{days}",)
        ).fetchall()

        recent_events = conn.execute(
            """SELECT * FROM analytics
               ORDER BY created_at DESC LIMIT 50"""
        ).fetchall()

        return {
            "total_messages": total_messages,
            "total_conversations": total_conversations,
            "events_by_type": {r["event_type"]: r["count"] for r in events},
            "recent_events": [dict(r) for r in recent_events]
        }
    finally:
        conn.close()


# Initialize on import
init_db()
