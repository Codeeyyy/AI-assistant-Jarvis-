#!/usr/bin/env fish
set -l dir (dirname (realpath (status --current-filename)))
set -x SEARXNG_SETTINGS_PATH "$dir/settings.yml"
source "$dir/searx-pyenv/bin/activate.fish"
cd "$dir/searxng-src"
python -m searx.webapp
