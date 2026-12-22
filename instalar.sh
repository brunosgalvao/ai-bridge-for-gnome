#!/bin/bash
# Instala o AI Bridge for GNOME para o usuário atual.
set -e
aqui=$(cd "$(dirname "$0")" && pwd)
dados=${XDG_DATA_HOME:-$HOME/.local/share}
destino=$dados/gnome-shell/extensions/widget-ia@local

command -v msgfmt glib-compile-schemas pw-play >/dev/null && python3 - 2>/dev/null <<'PY' || { echo "Missing components. On Fedora: sudo dnf install python3-gobject gtk4 libadwaita vte291-gtk4 pipewire-utils gettext"; exit 1; }
import gi
gi.require_version("Gtk", "4.0"); gi.require_version("Adw", "1"); gi.require_version("Vte", "3.91")
from gi.repository import Adw, Gtk, Vte
PY

glib-compile-schemas --strict "$aqui/extensao/schemas"
for po in "$aqui"/po/*.po; do
    pasta="$aqui/extensao/locale/$(basename "$po" .po)/LC_MESSAGES"
    mkdir -p "$pasta"
    msgfmt --check-format -o "$pasta/widget-ia.mo" "$po"
done
# Um link já existente é de quem está desenvolvendo: fica como está.
if [ ! -L "$destino" ]; then
    mkdir -p "$destino"
    cp -r "$aqui/extensao/." "$destino/"
fi
mkdir -p "$dados/applications"
sed "s|@PASTA@|$destino|g" "$aqui/local.WidgetIA.desktop.in" > "$dados/applications/local.WidgetIA.desktop"

echo "Done. Log out, log back in, then run:"
echo "  gnome-extensions enable widget-ia@local"
