# AI Bridge for GNOME

[English](README.md) · [Português](README.pt-BR.md) · **Español** · [日本語](README.ja.md)

![La luz pensando, esperándote y lista](previa.png)

Una bolita en la barra superior de GNOME que abre Claude Code y otras IA de terminal, y muestra con su color lo que están haciendo.

- 🔵 **Azul**: pensando
- 🟡 **Amarillo**: pide permiso
- 🟢 **Verde**: respuesta lista

Con varias conversaciones abiertas, el contorno se divide en una porción para cada una. Un clic te lleva a la que está llamando. Con la conversación oculta, un sonido discreto te avisa.

## IA

Claude Code, Google Antigravity, Codex y OpenCode informan de su propio estado. GitHub Copilot, Grok, Qwen, Kimi, Mistral Vibe, Goose, Crush, Amp y cualquier otra que se abra en la terminal también funcionan, con el estado deducido por el movimiento de la pantalla (sin el amarillo).

Cada IA debe estar instalada y con tu cuenta. AI Bridge solo abre su programa oficial en una terminal: no guarda contraseñas ni conversaciones. Las capturas pegadas quedan en `~/.cache/widget-ia` durante 7 días.

## Idiomas

Sigue el idioma del sistema: inglés, portugués, español, francés, alemán, italiano, ruso, japonés, coreano, chino simplificado, hindi y árabe. En cualquier otro, aparece en inglés. Las traducciones se hicieron con ayuda de IA; las correcciones son bienvenidas en [`po/`](po).

## Instalar

Hecho para GNOME 51 y probado solo en Fedora 45 con Wayland.

> ⚠️ No se ha probado en otras versiones de GNOME, pero puede que funcione. Para intentarlo por tu cuenta y riesgo, añade tu versión a `shell-version` en `extensao/metadata.json` antes de instalar. Por ejemplo: `["50", "51"]`.

```bash
sudo dnf install python3-gobject gtk4 libadwaita vte291-gtk4 pipewire-utils gettext
git clone https://github.com/brunosgalvao/ai-bridge-for-gnome.git
cd ai-bridge-for-gnome
./instalar.sh
```

Cierra la sesión, vuelve a entrar y ejecuta:

```bash
gnome-extensions enable widget-ia@local
```

**Haz clic** en la bolita o pulsa **Super+C** para abrir la conversación. **Clic derecho** para la configuración. **–** la oculta y sigue en marcha; **X** la finaliza.

## Desinstalar

```bash
gnome-extensions disable widget-ia@local
rm -r ~/.local/share/gnome-shell/extensions/widget-ia@local
rm ~/.local/share/applications/local.WidgetIA.desktop
```

## Licencia

[GPL-3.0-or-later](LICENSE). Los símbolos de las IA vienen de [lobe-icons](https://github.com/lobehub/lobe-icons) (MIT); las marcas pertenecen a sus empresas, sin relación con este proyecto.
