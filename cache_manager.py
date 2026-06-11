"""
In-memory LRU cache with TTL expiration for Wikipedia and web search results.
"""
import time
import logging
from collections import OrderedDict
from threading import Lock

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class TTLCache:
    """Thread-safe LRU cache with time-to-live expiration."""

    def __init__(self, max_size=200, default_ttl=3600):
        self._cache = OrderedDict()
        self._max_size = max_size
        self._default_ttl = default_ttl
        self._lock = Lock()
        self._hits = 0
        self._misses = 0

    def get(self, key):
        """Retrieve a value if it exists and hasn't expired."""
        with self._lock:
            if key in self._cache:
                value, expiry = self._cache[key]
                if time.time() < expiry:
                    self._cache.move_to_end(key)
                    self._hits += 1
                    return value
                else:
                    del self._cache[key]
            self._misses += 1
            return None

    def set(self, key, value, ttl=None):
        """Store a value with optional custom TTL."""
        with self._lock:
            ttl = ttl or self._default_ttl
            expiry = time.time() + ttl
            if key in self._cache:
                self._cache.move_to_end(key)
            self._cache[key] = (value, expiry)
            # Evict oldest entries if over capacity
            while len(self._cache) > self._max_size:
                self._cache.popitem(last=False)

    def clear(self):
        """Clear the entire cache."""
        with self._lock:
            self._cache.clear()
            self._hits = 0
            self._misses = 0

    def stats(self):
        """Return cache statistics."""
        with self._lock:
            total = self._hits + self._misses
            return {
                "size": len(self._cache),
                "max_size": self._max_size,
                "hits": self._hits,
                "misses": self._misses,
                "hit_rate": round(self._hits / total * 100, 1) if total > 0 else 0
            }


# Shared cache instances
wiki_cache = TTLCache(max_size=100, default_ttl=3600)       # 1 hour
search_cache = TTLCache(max_size=100, default_ttl=900)      # 15 minutes
