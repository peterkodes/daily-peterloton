"""Read-only deployment guard: every published article in the portal must exist
in the production article catalogue. Never publishes, edits, or deletes rows.
Optional --db-slugs JSON file allows a deterministic offline verification.
"""
import argparse
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
VIVA = "https://jyjrgdoeuzlvvpkymqsu.supabase.co"
SLUG = re.compile(r"[a-z0-9-]{1,180}")

class ArticleParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.slugs = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "article" and "data-article-slug" in attrs:
            slug = attrs["data-article-slug"]
            if not slug or not SLUG.fullmatch(slug) or attrs.get("id") != "article-" + slug:
                raise ValueError("Invalid article identity: " + str(slug))
            self.slugs.append(slug)

def catalogue():
    source = (ROOT / "reader-comments.js").read_text(encoding="utf-8")
    match = re.search(r"createClient\('https://jyjrgdoeuzlvvpkymqsu\.supabase\.co',\s*'(sb_publishable_[A-Za-z0-9_-]+)'\)", source)
    if not match:
        raise RuntimeError("Public Viva key missing or changed. Review the endpoint.")
    # Public read of already published slugs; no service-role secret.
    result = set()
    for offset in range(0, 100000, 1000):
        query = urlencode({"select":"slug", "status":"eq.published","order":"slug.asc","limit":1000,"offset":offset})
        req = Request(VIVA + "/rest/v1/articles?" + query, headers={"apikey":match.group(1),"Accept":"application/json"})
        with urlopen(req, timeout=20) as resp:
            page = json.load(resp)
        if not isinstance(page, list):
            raise RuntimeError("Unexpected catalogue response")
        result.update(row["slug"] for row in page)
        if len(page) < 1000:
            return result
    raise RuntimeError("Catalogue pagination exceeded safety limit")

def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--db-slugs",type=Path)
    cfg = args.parse_args()
    parser = ArticleParser()
    parser.feed((ROOT / "index.html").read_text(encoding="utf-8"))
    slugs = parser.slugs
    if not slugs or len(set(slugs)) != len(slugs):
        raise SystemExit("Missing or duplicate publication slugs")
    registered = set(json.loads(cfg.db_slugs.read_text())) if cfg.db_slugs else catalogue()
    missing = sorted(set(slugs)-registered)
    if missing:
        print("Publications absent from the comment catalogue:", *missing, sep="\n - ")
        raise SystemExit(1)
    print(f"Catalogue verified: {len(slugs)} published article identities; none missing.")

if __name__ == "__main__":
    main()
