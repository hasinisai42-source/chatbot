"""
Wikipedia search and article summarization for the chatbot knowledge base.
"""
import requests
import logging
from cache_manager import wiki_cache

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

USER_AGENT = "AIChatbot/1.0 (Educational Project)"
HEADERS = {"User-Agent": USER_AGENT}
WIKI_API_URL = "https://en.wikipedia.org/w/api.php"


def search_wikipedia(query, limit=3):
    """
    Search Wikipedia and return top matching titles.
    Returns a list of title strings.
    """
    if not query or not query.strip():
        return []

    cache_key = f"wiki_search:{query.strip().lower()}"
    cached = wiki_cache.get(cache_key)
    if cached is not None:
        logger.info(f"Wikipedia search cache hit for '{query}'")
        return cached

    params = {
        "action": "opensearch",
        "search": query.strip(),
        "limit": limit,
        "namespace": 0,
        "format": "json"
    }

    try:
        resp = requests.get(WIKI_API_URL, headers=HEADERS, params=params, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        titles = data[1] if len(data) > 1 else []
        wiki_cache.set(cache_key, titles)
        return titles
    except Exception as e:
        logger.error(f"Wikipedia search error for '{query}': {e}")
        return []


def fetch_article_summary(title, max_chars=2000):
    """
    Fetch the intro/summary, image, and URL for a Wikipedia article.
    Returns a dict with title, summary, image_url, page_url, success.
    """
    if not title:
        return {"title": "", "summary": "", "image_url": None, "page_url": "", "success": False}

    cache_key = f"wiki_article:{title.lower()}"
    cached = wiki_cache.get(cache_key)
    if cached is not None:
        logger.info(f"Wikipedia article cache hit for '{title}'")
        return cached

    params = {
        "action": "query",
        "format": "json",
        "titles": title,
        "prop": "extracts|pageimages|info",
        "exintro": True,
        "explaintext": True,
        "piprop": "original",
        "inprop": "url",
        "redirects": 1
    }

    try:
        resp = requests.get(WIKI_API_URL, headers=HEADERS, params=params, timeout=10)
        resp.raise_for_status()
        data = resp.json()

        pages = data.get("query", {}).get("pages", {})
        if not pages:
            return {"title": title, "summary": "", "image_url": None, "page_url": "", "success": False}

        page_id = list(pages.keys())[0]
        if page_id == "-1":
            return {"title": title, "summary": "", "image_url": None, "page_url": "", "success": False}

        page = pages[page_id]
        summary = page.get("extract", "")
        if len(summary) > max_chars:
            summary = summary[:max_chars].rsplit(".", 1)[0] + "."

        result = {
            "title": page.get("title", title),
            "summary": summary,
            "image_url": page.get("original", {}).get("source"),
            "page_url": page.get("fullurl", f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}"),
            "success": True
        }
        wiki_cache.set(cache_key, result)
        return result

    except Exception as e:
        logger.error(f"Wikipedia article fetch error for '{title}': {e}")
        return {"title": title, "summary": "", "image_url": None, "page_url": "", "success": False}


def get_knowledge(query, max_articles=2):
    """
    Search Wikipedia and fetch summaries for a query.
    Returns a list of article dicts with title, summary, page_url.
    """
    titles = search_wikipedia(query, limit=max_articles + 2)
    if not titles:
        return []

    articles = []
    for t in titles[:max_articles]:
        article = fetch_article_summary(t)
        if article["success"] and article["summary"]:
            articles.append(article)

    logger.info(f"Wikipedia knowledge: found {len(articles)} articles for '{query}'")
    return articles


def format_knowledge_context(articles):
    """
    Format Wikipedia articles into a context string for the AI.
    """
    if not articles:
        return ""

    parts = ["Here is relevant information from Wikipedia:\n"]
    for i, article in enumerate(articles, 1):
        parts.append(f"**Source {i}: {article['title']}** ({article['page_url']})")
        parts.append(article["summary"])
        parts.append("")

    return "\n".join(parts)
