#!/usr/bin/env bash
# Gera os ícones do app (build/icons) a partir de assets/icone*.svg. Requer rsvg-convert.
set -euo pipefail
cd "$(dirname "$0")/.."
rsvg-convert -w 180 -h 180 assets/icone.svg -o build/icons/apple-touch-icon.png
rsvg-convert -w 192 -h 192 assets/icone.svg -o build/icons/icon-192.png
rsvg-convert -w 512 -h 512 assets/icone.svg -o build/icons/icon-512.png
rsvg-convert -w 512 -h 512 assets/icone-maskable.svg -o build/icons/icon-maskable-512.png
# Favicon (aba do navegador): SVG para navegadores atuais, PNG 32 e .ico (16/32/48)
# na raiz para quem pede /favicon.ico direto. O .ico requer ImageMagick (convert).
cp assets/icone.svg build/icons/favicon.svg
rsvg-convert -w 32 -h 32 assets/icone.svg -o build/icons/favicon-32.png
tmp=$(mktemp -d)
for s in 16 32 48; do rsvg-convert -w $s -h $s assets/icone.svg -o "$tmp/f$s.png"; done
convert "$tmp/f16.png" "$tmp/f32.png" "$tmp/f48.png" build/favicon.ico
rm -rf "$tmp"
echo "ícones gerados em build/icons e build/favicon.ico"
