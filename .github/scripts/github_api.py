"""Minimal GitHub REST client for the overview generators in this folder.

Reads the token from GH_TOKEN or GITHUB_TOKEN; works without one at 60 requests per hour.
"""
import json
import os
import re
import urllib.error
import urllib.request

API = "https://api.github.com"


def _request(url):
    req = urllib.request.Request(url)
    req.add_header("Accept", "application/vnd.github+json")
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    return urllib.request.urlopen(req, timeout=30)


def get_all(path):
    """GET a list endpoint, following the Link header across all pages."""
    url = API + path
    items = []
    while url:
        with _request(url) as res:
            items.extend(json.load(res))
            nxt = re.search(r'<([^>]+)>;\s*rel="next"', res.headers.get("Link") or "")
        url = nxt.group(1) if nxt else None
    return items


def raw_json(repo, ref, path):
    """A JSON file of a public repository at a commit, from raw.githubusercontent.com (no API quota).
    Returns None when the file does not exist there."""
    url = f"https://raw.githubusercontent.com/{repo}/{ref}/{path}"
    try:
        with urllib.request.urlopen(url, timeout=30) as res:
            return json.load(res)
    except urllib.error.HTTPError as err:
        if err.code == 404:
            return None
        raise


def get(path):
    """GET one object. Returns None when it does not exist (404) or the repository is empty (409)."""
    try:
        with _request(API + path) as res:
            return json.load(res)
    except urllib.error.HTTPError as err:
        if err.code in (404, 409):
            return None
        raise
