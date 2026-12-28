#!/bin/bash
cd "$(dirname "$0")" && python3 scripts/update_data.py
echo; read -n 1 -s -r -p "Appuyez sur une touche pour fermer."
