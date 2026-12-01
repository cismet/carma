#!/usr/bin/env python3
"""Write the profile README of the carma-pr-deployments org.

Lists the open pull requests of cismet/carma that have a preview, with links.
Output is deterministic (no "generated at" stamp), so the workflow only commits
when a preview appeared, moved or went away.

Usage: GH_TOKEN=... pr_preview_overview.py > profile/README.md
"""
import json
import os
import re
import sys
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

ORG = os.environ.get("PREVIEW_ORG", "carma-pr-deployments")
REPO = os.environ.get("SOURCE_REPO", "cismet/carma")
OLD_BASE = "https://cismet.github.io/carma-pr-deployments"
DASHBOARD = f"https://{ORG}.github.io/"
TZ = ZoneInfo("Europe/Berlin")


def gh(path):
    """GET a list endpoint, following the Link header across all pages."""
    url = "https://api.github.com" + path
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    items = []
    while url:
        req = urllib.request.Request(url)
        req.add_header("Accept", "application/vnd.github+json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        with urllib.request.urlopen(req, timeout=30) as res:
            items.extend(json.load(res))
            nxt = re.search(r'<([^>]+)>;\s*rel="next"', res.headers.get("Link") or "")
        url = nxt.group(1) if nxt else None
    return items


def deploy_apps(body):
    m = re.search(r"deploy:\s*(\[[^\n]*\])", body or "")
    if not m:
        return None
    try:
        apps = json.loads(m.group(1))
    except ValueError:
        return None
    return [a for a in apps if isinstance(a, str)] if isinstance(apps, list) else None


def cell(text):
    return str(text).replace("|", "\\|").replace("\n", " ").strip()


def when(iso):
    t = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(TZ)
    return t.strftime("%Y-%m-%d %H:%M")


def main():
    repos = gh(f"/orgs/{ORG}/repos?per_page=100&type=public")
    pulls = gh(f"/repos/{REPO}/pulls?state=open&per_page=100")

    live = {}
    for r in repos:
        m = re.match(r"^pr-(\d+)-(.+)$", r["name"])
        if m:
            url = r.get("homepage") or f"https://{ORG}.github.io/{r['name']}/"
            live.setdefault(int(m.group(1)), []).append((m.group(2), url, r["pushed_at"]))

    new_rows, old_rows, without = [], [], 0
    for p in sorted(pulls, key=lambda p: -p["number"]):
        n = p["number"]
        pr = f"[#{n}]({p['html_url']})"
        title = cell(p["title"])
        author = cell(p["user"]["login"])
        apps = deploy_apps(p.get("body"))
        mine = sorted(live.get(n, []))
        if mine:
            links = ", ".join(f"[{cell(a)}]({u})" for a, u, _ in mine)
            newest = max(t for _, _, t in mine)
            new_rows.append(f"| {pr} | {title} | {author} | {links} | {when(newest)} |")
        rest = [a for a in (apps or []) if a not in {x[0] for x in mine}]
        if rest and not mine:
            links = ", ".join(f"[{cell(a)}]({OLD_BASE}/{n}/{a}/)" for a in rest)
            old_rows.append(f"| {pr} | {title} | {author} | {links} |")
        if apps is None:
            without += 1

    out = []
    out.append('<picture>')
    out.append(f'  <source media="(prefers-color-scheme: dark)" srcset="{DASHBOARD}cismet-wordmark-dark.svg">')
    out.append(f'  <img alt="cismet" height="28" src="{DASHBOARD}cismet-wordmark-light.svg">')
    out.append('</picture>')
    out.append("")
    out.append("### carma PR previews")
    out.append("")
    out.append(f"Running previews of open pull requests in [{REPO}](https://github.com/{REPO}). Each PR and app gets its own repository `pr-<number>-<app>`, created by the first deploy and deleted when the PR is closed.")
    out.append("")
    out.append(f"**[Dashboard with deploy status, QR codes and all open PRs]({DASHBOARD})**")
    out.append("")
    if new_rows:
        out.append("| PR | Title | Author | Preview | Deployed |")
        out.append("|---|---|---|---|---|")
        out.extend(new_rows)
    else:
        out.append("No pull request has a preview right now.")
    out.append("")
    if old_rows:
        out.append("<details>")
        out.append(f"<summary>{len(old_rows)} PRs still on the old shared site (until their next commit)</summary>")
        out.append("")
        out.append("| PR | Title | Author | Preview |")
        out.append("|---|---|---|---|")
        out.extend(old_rows)
        out.append("")
        out.append("</details>")
        out.append("")
    if without:
        out.append(f"{without} open PRs have no deploy line. To get a preview, put this line into the PR description:")
    else:
        out.append("To get a preview, put this line into the PR description:")
    out.append("")
    out.append("```")
    out.append('deploy: ["geoportal"]')
    out.append("```")
    sys.stdout.write("\n".join(out) + "\n")


if __name__ == "__main__":
    main()
