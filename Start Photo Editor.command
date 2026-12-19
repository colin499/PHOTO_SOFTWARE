#!/bin/zsh
cd "$(dirname "$0")"
PY=$(command -v python3 || echo /usr/bin/python3)
exec "$PY" serve.py
