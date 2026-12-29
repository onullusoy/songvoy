#!/usr/bin/env bash
# Publish only the tested static tree. Keep the deployment branch independent
# of the source tree and use a normal fast-forward push for each update.
set -euo pipefail
revision=${1:?Pass the approved full main commit SHA}
[[ $(git branch --show-current) == main ]]
[[ $(git rev-parse HEAD) == "$revision" ]]
[[ -z $(git status --porcelain) ]]
[[ $(git ls-remote origin refs/heads/main | cut -f1) == "$revision" ]]
REQUIRE_WEB_CLIENT=1 npm run build:pages
npm run test:pages
[[ -z $(git status --porcelain) ]]
[[ $(git rev-parse HEAD) == "$revision" ]]
parent=$(git ls-remote origin refs/heads/gh-pages | cut -f1)
parents=()
if [[ -n "$parent" ]]; then
  git fetch --quiet origin refs/heads/gh-pages
  parents=(-p "$parent")
fi
tree=$(
  for file in .nojekyll LICENSE app.css app.js fflate-license.txt icon.png index.html privacy.html; do
    printf '100644 blob %s\t%s\n' "$(git hash-object -w -- "dist/pages/$file")" "$file"
  done | git mktree
)
if [[ -n "$parent" && $(git rev-parse "$parent^{tree}") == "$tree" ]]; then
  echo "This build is already published."
  exit 0
fi
commit=$(git commit-tree "$tree" "${parents[@]}" -m "Publish SongVoy web guide from $revision")
git push origin "$commit:refs/heads/gh-pages"
