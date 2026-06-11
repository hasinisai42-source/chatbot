"""
Web search integration using DuckDuckGo for live/current information.
"""
import logging
import requests
from cache_manager import search_cache

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def search_web(query, max_results=5):
    """
    Search the web using DuckDuckGo and return results.
    Returns a list of dicts with title, snippet, url.
    """
    if not query or not query.strip():
        return []

    cache_key = f"web_search:{query.strip().lower()}"
    cached = search_cache.get(cache_key)
    if cached is not None:
        logger.info(f"Web search cache hit for '{query}'")
        return cached

    try:
        from duckduckgo_search import DDGS
        with DDGS() as ddgs:
            raw_results = list(ddgs.text(query.strip(), max_results=max_results))

        results = []
        for r in raw_results:
            results.append({
                "title": r.get("title", ""),
                "snippet": r.get("body", ""),
                "url": r.get("href", "")
            })

        search_cache.set(cache_key, results)
        logger.info(f"Web search: found {len(results)} results for '{query}'")
        return results

    except ImportError:
        logger.warning("duckduckgo-search not installed, using fallback")
        return _fallback_search(query, max_results)
    except Exception as e:
        logger.error(f"Web search error for '{query}': {e}")
        return _fallback_search(query, max_results)


def _fallback_search(query, max_results=5):
    """Fallback search using DuckDuckGo instant answer API."""
    cache_key = f"web_fallback:{query.strip().lower()}"
    cached = search_cache.get(cache_key)
    if cached is not None:
        return cached

    try:
        resp = requests.get(
            "https://api.duckduckgo.com/",
            params={"q": query, "format": "json", "no_html": 1, "skip_disambig": 1},
            headers={"User-Agent": "AIChatbot/1.0"},
            timeout=10
        )
        resp.raise_for_status()
        data = resp.json()

        results = []

        # Abstract (main answer)
        if data.get("AbstractText"):
            results.append({
                "title": data.get("Heading", query),
                "snippet": data["AbstractText"],
                "url": data.get("AbstractURL", "")
            })

        # Related topics
        for topic in data.get("RelatedTopics", [])[:max_results - len(results)]:
            if isinstance(topic, dict) and topic.get("Text"):
                results.append({
                    "title": topic.get("Text", "")[:80],
                    "snippet": topic.get("Text", ""),
                    "url": topic.get("FirstURL", "")
                })

        search_cache.set(cache_key, results)
        return results

    except Exception as e:
        logger.error(f"Fallback search error for '{query}': {e}")
        return []


def format_search_context(results):
    """Format web search results into a context string for the AI."""
    if not results:
        return ""

    parts = ["Here is relevant information from web search:\n"]
    for i, r in enumerate(results, 1):
        parts.append(f"**Source {i}: {r['title']}** ({r['url']})")
        parts.append(r["snippet"])
        parts.append("")

    return "\n".join(parts)


def needs_web_search(message):
    """
    Heuristic to determine if a message likely needs web search
    (current events, recent info, etc.)
    """
    keywords = [
        "today", "latest", "recent", "current", "news", "now",
        "2024", "2025", "2026", "this year", "this month", "this week",
        "right now", "happening", "update", "score", "weather",
        "price", "stock", "live", "breaking", "trending"
    ]
    lower = message.lower()
    return any(kw in lower for kw in keywords)
