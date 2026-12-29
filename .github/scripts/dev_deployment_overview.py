#!/usr/bin/env python3
"""Write the overview of a carma dev deployment org (DEV_ORG, default carma-dev-deployments;
also used for carma-dev-playground-deployments).

Two files, both into the directory given as the only argument:

- profile/README.md: the table on https://github.com/<org>
- deployments.json: the same data for the dashboard at https://<org>.github.io/,
  which reads it from raw.githubusercontent.com and so needs no GitHub API calls for it

For every repository that deployment-config.json deploys to the dev org (targets auto.dev,
manual.dev, manual.stable) it lists the address, when the gh-pages branch was last written
and which commit of cismet/carma it holds (the deploy writes "deploy: cismet/carma@<sha>" as
the commit message), plus the live target of the same project with its version: the
"version" of the app's src/version.json in the live build. The commit message names the commit
the deploy run started from; a live deploy with a version bump commits the new version.json
right on top of it and builds that, so the bump commit whose parent is the named commit holds
the deployed version. The Live column only appears when at least one project has a live target
outside its own dev repository (has_live in deployments.json); playgrounds deploy live into the
dev repository itself. Projects whose name starts with "__disabled" are skipped.

Output is deterministic (no "generated at" stamp), so the workflow only commits when a
deployment changed.

Usage: GH_TOKEN=... dev_deployment_overview.py <output-directory>
"""
import json
import os
import re
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

from github_api import get, get_all, raw_json

ORG = os.environ.get("DEV_ORG", "carma-dev-deployments")
REPO = os.environ.get("SOURCE_REPO", "cismet/carma")
CONFIG = os.environ.get("DEPLOYMENT_CONFIG", "deployment-config.json")
DASHBOARD = f"https://{ORG}.github.io/"
TZ = ZoneInfo("Europe/Berlin")
DEPLOY_COMMIT = re.compile(r"cismet/carma@([0-9a-f]{40})")

# Heading, intro and first column of the README per org.
SITES = {
    "carma-dev-deployments": {
        "title": "carma dev deployments",
        "intro": "The apps of [{repo}](https://github.com/{repo}) as built from its `dev` branch, one repository per app. A push to `dev` rebuilds the apps it touches; a single app can also be deployed by hand from the Deployment workflow.",
        "column": "App",
    },
    "carma-dev-playground-deployments": {
        "title": "carma playground deployments",
        "intro": "The playgrounds of [{repo}](https://github.com/{repo}) as built from its `dev` branch, one repository per playground. A push to `dev` rebuilds the playgrounds it touches; a single playground can also be deployed by hand from the Deployment workflow.",
        "column": "Playground",
    },
}
SITE = SITES.get(ORG, {**SITES["carma-dev-deployments"], "title": ORG})


def pages_url(org, name, homepage=None):
    url = homepage or f"https://{org}.github.io/{name}/"
    return url if url.endswith("/") else url + "/"


def read_targets(config):
    """Map dev org repository -> {project, target} from deployment-config.json."""
    targets = {}
    for project, entry in config["projects"].items():
        if project.startswith("__disabled"):
            continue
        deployment = entry.get("deployment", {})
        for kind, name in (("auto", "dev"), ("manual", "dev"), ("manual", "stable")):
            pages = deployment.get(kind, {}).get(name, {}).get("pages") or {}
            if pages.get("org") == ORG and pages.get("prj"):
                targets.setdefault(pages["prj"], {"project": project, "target": name})
    return targets


def live_target(config, project):
    live = config["projects"][project].get("deployment", {}).get("manual", {}).get("live") or {}
    pages = live.get("pages") or {}
    # A pages entry without org/prj only carries build envs for the container image.
    if pages.get("org") and pages.get("prj"):
        return {"kind": "pages", "org": pages["org"], "repo": pages["prj"]}
    if "container" in live:
        return {"kind": "container", "image": live["container"].get("image", "").rstrip(":")}
    return None


def src_path(config, project):
    """Source folder of a project, derived from projectPath the way deployment.yml does it:
    ./dist/apps/wuppertal/geoportal -> apps/wuppertal/geoportal/src"""
    path = config["projects"][project].get("projectPath", "")
    return path.removeprefix("./dist/").removeprefix("dist/").strip("/") + "/src"


commit_titles = {}
versions = {}
version_history = {}


def version_at(sha, src):
    if (sha, src) not in versions:
        data = raw_json(REPO, sha, f"{src}/version.json")
        versions[(sha, src)] = data.get("version") if isinstance(data, dict) else None
    return versions[(sha, src)]


def deployed_version(sha, src):
    """Version a deploy started from commit sha has built: the bump commit on top of sha if the
    run made one, else the version at sha."""
    if src not in version_history:
        version_history[src] = get(f"/repos/{REPO}/commits?path={src}/version.json&per_page=30") or []
    for c in version_history[src]:
        if any(p["sha"] == sha for p in c.get("parents", [])):
            return version_at(c["sha"], src)
    return version_at(sha, src)


def deployed(org, repo, src=None):
    """Date and carma commit of the newest gh-pages commit, or None without a gh-pages branch.
    With src, also the app version at that commit."""
    head = get(f"/repos/{org}/{repo}/commits/gh-pages")
    if not head:
        return None
    m = DEPLOY_COMMIT.search(head["commit"]["message"])
    sha = m.group(1) if m else None
    if sha and sha not in commit_titles:
        commit = get(f"/repos/{REPO}/commits/{sha}")
        commit_titles[sha] = commit["commit"]["message"].split("\n", 1)[0] if commit else None
    result = {
        "at": head["commit"]["committer"]["date"],
        "commit": sha,
        "title": commit_titles.get(sha) if sha else None,
    }
    if src:
        result["version"] = deployed_version(sha, src) if sha else None
    return result


def collect():
    with open(CONFIG) as f:
        config = json.load(f)
    targets = read_targets(config)
    repos = {r["name"]: r for r in get_all(f"/orgs/{ORG}/repos?per_page=100&type=public")}
    live_repos = {}

    deployments, missing = [], []
    for name in sorted(targets, key=lambda n: (targets[n]["project"], n)):
        project, target = targets[name]["project"], targets[name]["target"]
        repo = repos.get(name)
        if not repo:
            missing.append({"repo": name, "project": project, "target": target})
            continue
        entry = {
            "repo": name,
            "project": project,
            "target": target,
            "url": pages_url(ORG, name, repo.get("homepage")),
            "deployed": deployed(ORG, name),
            "live": None,
        }
        live = live_target(config, project) if target == "dev" else None
        if live and live["kind"] == "pages":
            if live["org"] == ORG and live["repo"] == name:
                live = {"kind": "same"}
            else:
                if live["org"] not in live_repos:
                    live_repos[live["org"]] = {r["name"]: r for r in get_all(f"/orgs/{live['org']}/repos?per_page=100&type=public")}
                live_repo = live_repos[live["org"]].get(live["repo"])
                live = {
                    "kind": "pages",
                    "repo": f"{live['org']}/{live['repo']}",
                    # No repository yet: the first live deploy creates it.
                    "url": pages_url(live["org"], live["repo"], live_repo.get("homepage")) if live_repo else None,
                    "deployed": deployed(live["org"], live["repo"], src_path(config, project)) if live_repo else None,
                }
        entry["live"] = live
        deployments.append(entry)

    others = [
        {"repo": r["name"], "url": pages_url(ORG, r["name"], r.get("homepage")) if r.get("has_pages") else None}
        for name, r in sorted(repos.items())
        if name not in targets and name != ".github" and not name.endswith(".github.io")
    ]
    has_live = any(d["live"] and d["live"]["kind"] != "same" for d in deployments)
    return {"org": ORG, "source": REPO, "has_live": has_live, "deployments": deployments, "missing": missing, "others": others}


# ---------- README ----------
def cell(text):
    return str(text).replace("|", "\\|").replace("\n", " ").strip()


def when(iso):
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(TZ).strftime("%Y-%m-%d %H:%M")


def short(text, limit=64):
    text = cell(text)
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def commit_cell(d):
    if not d or not d["commit"]:
        return ""
    link = f"[`{d['commit'][:7]}`](https://github.com/{REPO}/commit/{d['commit']})"
    return f"{link} {short(d['title'])}" if d["title"] else link


def live_cell(live):
    if not live:
        return ""
    if live["kind"] == "same":
        return "same repository"
    if live["kind"] == "container":
        return f"container `{cell(live['image'])}`"
    if not live["url"]:
        return "not deployed yet"
    version = (live["deployed"] or {}).get("version")
    text = f"[{cell(version)}]({live['url']})" if version else f"[live]({live['url']})"
    if live["deployed"]:
        text += f" {when(live['deployed']['at'])[:10]}"
    return text


def readme(data):
    has_live = data["has_live"]
    header = [f"| {SITE['column']} | Deployed | carma commit |" + (" Live |" if has_live else ""),
              "|---|---|---|" + ("---|" if has_live else "")]
    rows = lambda items: [
        f"| [{cell(d['project'])}]({d['url']}) | {when(d['deployed']['at']) if d['deployed'] else 'not built yet'} | {commit_cell(d['deployed'])} |"
        + (f" {live_cell(d['live'])} |" if has_live else "")
        for d in items
    ]
    dev = [d for d in data["deployments"] if d["target"] == "dev"]
    stable = [d for d in data["deployments"] if d["target"] == "stable"]

    out = []
    out.append('<picture>')
    out.append(f'  <source media="(prefers-color-scheme: dark)" srcset="{DASHBOARD}cismet-wordmark-dark.svg">')
    out.append(f'  <img alt="cismet" height="28" src="{DASHBOARD}cismet-wordmark-light.svg">')
    out.append('</picture>')
    out.append("")
    out.append(f"### {SITE['title']}")
    out.append("")
    out.append(SITE["intro"].format(repo=REPO) + " Times are German local time.")
    out.append("")
    out.append(f"**[Dashboard with search, QR codes and the latest deploy runs]({DASHBOARD})**")
    out.append("")
    out.extend(header)
    out.extend(rows(dev))
    out.append("")
    if stable:
        out.append("#### Stable builds")
        out.append("")
        out.append("Deployed by hand with target `stable`, for demos that must not change with every push.")
        out.append("")
        out.extend(header)
        out.extend(rows(stable))
        out.append("")
    if data["missing"]:
        names = ", ".join(f"`{cell(m['repo'])}`" for m in data["missing"])
        out.append(f"Configured but not created yet (the next deploy creates them): {names}")
        out.append("")
    if data["others"]:
        out.append("<details>")
        out.append(f"<summary>{len(data['others'])} other repositories, not deployed from carma</summary>")
        out.append("")
        for o in data["others"]:
            link = f" ([page]({o['url']}))" if o["url"] else ""
            out.append(f"- [{cell(o['repo'])}](https://github.com/{ORG}/{o['repo']}){link}")
        out.append("")
        out.append("</details>")
        out.append("")
    return "\n".join(out)


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: dev_deployment_overview.py <output-directory>")
    target = sys.argv[1]
    data = collect()
    os.makedirs(os.path.join(target, "profile"), exist_ok=True)
    with open(os.path.join(target, "profile", "README.md"), "w") as f:
        f.write(readme(data))
    with open(os.path.join(target, "deployments.json"), "w") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
        f.write("\n")


if __name__ == "__main__":
    main()
