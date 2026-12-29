#!/usr/bin/env bash
# Called by .github/workflows/deployment.yml. Every live app has a branch live/<app> that holds
# the state that is live, so that a hotfix or a text release ships without the unreleased work on
# dev. An app gets its branch with its next live deploy.
#
#   live-branch.sh collab <app> [version]  choose the collab texts: newest, or the given version
#   live-branch.sh check <app>             before a live deploy: is this the right branch, and does
#                                          it contain every hotfix made on live/<app>?
#   live-branch.sh record <app>            after a live deploy: bring live/<app> to what was built,
#                                          create it if the app has none yet

set -euo pipefail

WUPPERTAL="libraries/collaboration/carma-wuppertal-collab/wuppertal-collab-submodule"
PECHER="libraries/collaboration/carma-pecher-collab/pecher-collab-submodule"

command="${1:-}"
app="${2:-}"
branch="${GITHUB_REF_NAME:-$(git rev-parse --abbrev-ref HEAD)}"
live="live/$app"

die() {
  echo "::error::$*"
  exit 1
}

[ -n "$app" ] || die "Usage: live-branch.sh collab|check|record <app> [version]"

# Fetches live/<app>. Fails when the app has no such branch, aborts when GitHub cannot be asked.
fetch_live() {
  local rc=0
  git ls-remote --exit-code --heads origin "refs/heads/$live" > /dev/null || rc=$?
  [ "$rc" -ne 2 ] || return 1
  [ "$rc" -eq 0 ] || die "Could not ask origin for the branch $live"
  git fetch --quiet origin "+refs/heads/$live:refs/remotes/origin/$live" \
    || die "Could not fetch the branch $live"
}

# The source folder of an app, e.g. apps/wuppertal/geoportal.
source_path() {
  jq -r --arg app "$app" '.projects[$app].projectPath // empty' deployment-config.json | sed 's|^\./dist/||'
}

# The collab repository an app takes its texts from.
collab_path() {
  if grep -rqs "@carma-collab/pecher" "$(source_path)"; then echo "$PECHER"; else echo "$WUPPERTAL"; fi
}

collab_version() {
  jq -r .version "$1/package.json"
}

choose_collab() {
  local version="${1#v}" path chosen="newest"
  path=$(collab_path)

  # On live/* the submodules were initialised at the recorded commits. Only cage stays there.
  if [[ "$branch" == live/* ]]; then
    git submodule update --remote -- "$WUPPERTAL" "$PECHER"
  fi

  if [ -n "$version" ]; then
    [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] \
      || die "'$version' is not a collab version. Expected something like 1.5.4, or nothing for the newest."
    git -C "$path" rev-parse --quiet --verify "refs/tags/v$version^{commit}" > /dev/null \
      || die "$(basename "$path") has no version $version"
    git -C "$path" checkout --quiet --detach "refs/tags/v$version"
    chosen="chosen"
  fi

  echo "Texts for $app: $(basename "$path") $(collab_version "$path") ($chosen)" \
    | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
}

check() {
  if [[ "$branch" == live/* && "$branch" != "$live" ]]; then
    die "$branch holds what is live for another app. Deploy $app from $live or dev."
  fi
  [ "$branch" != "$live" ] || return 0
  fetch_live || return 0

  # Everything before the last full release was already dealt with when that release was made.
  local last_release range missing="" commit
  last_release=$(git rev-list -1 --merges --first-parent --grep='^Live-State: ' "origin/$live" ^HEAD)
  range=("origin/$live" ^HEAD)
  [ -z "$last_release" ] || range+=("^$last_release")

  while read -r commit; do
    [ -n "$commit" ] || continue
    case "$(git log -1 --format=%B "$commit")" in
      *"Live-State: "* | "Update version.json based on "*) continue ;;
    esac
    # Same change on this branch, or a cherry-pick that says so.
    if git cherry HEAD "$commit" "$commit^" | grep -q "^- "; then continue; fi
    if [ -n "$(git log -1 --format=%h --fixed-strings --grep="cherry picked from commit $commit" HEAD)" ]; then
      continue
    fi
    missing+="  $(git log -1 --format='%h %s (%an)' "$commit")"$'\n'
  done < <(git rev-list --no-merges "${range[@]}")

  [ -n "$missing" ] || return 0
  echo "These hotfixes are live for $app but not on $branch:"
  printf '%s' "$missing"
  echo "Bring them over with: git cherry-pick -x <commit>"
  die "Stopped: this deploy would undo hotfixes that are live for $app (list above)."
}

record() {
  local index tree commit version path exists=true parents=(-p HEAD)
  fetch_live || exists=false

  # A separate index, so the build's own changes to the checkout stay out of the commit.
  index=$(mktemp -u "$(git rev-parse --absolute-git-dir)/live-index.XXXXXX")
  export GIT_INDEX_FILE="$index"
  git read-tree HEAD
  # shellcheck disable=SC2016 # git submodule foreach expands $sm_path itself
  while read -r _ sha path; do
    git update-index --cacheinfo "160000,$sha,$path"
  done < <(git submodule foreach --quiet 'echo "- $(git rev-parse HEAD) $sm_path"')
  tree=$(git write-tree)
  unset GIT_INDEX_FILE
  rm -f "$index"

  if [ "$branch" = "$live" ]; then
    [ "$tree" != "$(git rev-parse 'HEAD^{tree}')" ] || return 0
  elif [ "$exists" = true ]; then
    # A full release: the new state replaces the old one, whose history stays reachable.
    # Checked again, a hotfix may have been pushed while this build was running.
    check
    parents+=(-p "origin/$live")
  fi

  version=$(jq -r '.version // "0.0.0"' "$(source_path)/src/version.json")
  path=$(collab_path)
  commit=$(git commit-tree "$tree" "${parents[@]}" \
    -m "Record what is live: $app $version with collab $(collab_version "$path")" \
    -m "Live-State: $app $version")
  git push origin "$commit:refs/heads/$live" \
    || die "$app is deployed, but $live could not be created or updated. Until it is, do not deploy from $live."
}

case "$command" in
  collab) choose_collab "${3:-}" ;;
  check) check ;;
  record) record ;;
  *) die "Unknown command: $command" ;;
esac
