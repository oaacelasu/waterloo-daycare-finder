#!/bin/bash
# Regenerate report.html and push to GitHub Pages
set -e
npm run report
git add report.html data/providers/
git diff --cached --quiet && echo "Nothing to commit." && exit 0
git commit -m "chore: update report $(date +%Y-%m-%d)"
git push
echo "Published: https://oaacelasu.github.io/waterloo-daycare-finder/report.html"
