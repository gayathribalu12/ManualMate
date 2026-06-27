from urllib.parse import urlparse, urlunparse
import hashlib

def normalize_url(url: str) -> str:
    """
    Normalizes a URL by:
    1. Converting scheme and netloc to lowercase.
    2. Stripping query parameters, fragments, and trailing slashes.
    3. Ensuring a consistent path representation.
    """
    if not url:
        return ""
    
    # Clean up whitespace
    url = url.strip()
    
    # Standardize protocol if missing
    if not url.startswith(("http://", "https://")):
        url = "https://" + url

    try:
        parsed = urlparse(url)
        # Lowercase scheme and host
        scheme = parsed.scheme.lower()
        netloc = parsed.netloc.lower()
        
        # Remove default ports if present
        if scheme == "http" and netloc.endswith(":80"):
            netloc = netloc[:-3]
        elif scheme == "https" and netloc.endswith(":443"):
            netloc = netloc[:-4]
            
        path = parsed.path
        # Strip trailing slash from path (unless it is just '/')
        if len(path) > 1 and path.endswith("/"):
            path = path[:-1]
        if not path:
            path = "/"
            
        # Rebuild without query params or fragments
        normalized = urlunparse((scheme, netloc, path, "", "", ""))
        return normalized
    except Exception:
        return url

def is_same_domain(url: str, base_url: str) -> bool:
    """
    Returns True if the url is on the same host/domain (or subdomain) as base_url.
    """
    try:
        parsed_url = urlparse(normalize_url(url))
        parsed_base = urlparse(normalize_url(base_url))
        
        host_url = parsed_url.netloc
        host_base = parsed_base.netloc
        
        # Exact match or subdomain match
        return host_url == host_base or host_url.endswith("." + host_base)
    except Exception:
        return False

def get_url_hash(url: str) -> str:
    """
    Returns an MD5 hash of the normalized URL for indexing.
    """
    norm = normalize_url(url)
    return hashlib.md5(norm.encode("utf-8")).hexdigest()
