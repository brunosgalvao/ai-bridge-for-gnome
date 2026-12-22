# AI Bridge for GNOME

**English** · [Português](README.pt-BR.md) · [Español](README.es.md) · [日本語](README.ja.md)

![The light while thinking, waiting for you and done](previa.png)

A small light in the GNOME top bar that opens Claude Code and other terminal AIs, and shows by color what they are doing.

- 🔵 **Blue**: thinking
- 🟡 **Yellow**: needs your permission
- 🟢 **Green**: answer ready

With several conversations open, the ring splits into one slice for each. One click takes you to the one that is calling. While the conversation is hidden, a soft sound lets you know.

## AIs

Claude Code, Google Antigravity, Codex and OpenCode report their own state. GitHub Copilot, Grok, Qwen, Kimi, Mistral Vibe, Goose, Crush, Amp and any other AI that opens in a terminal also work, with the state guessed from screen movement (no yellow).

Each AI must be installed and signed in with your own account. AI Bridge only opens its official program in a terminal: it does not store passwords or conversations. Pasted screenshots stay in `~/.cache/widget-ia` for 7 days.

## Languages

It follows the system language: English, Portuguese, Spanish, French, German, Italian, Russian, Japanese, Korean, Simplified Chinese, Hindi and Arabic. Any other language falls back to English. The translations were made with AI help; corrections are welcome in [`po/`](po).

## Install

Made for GNOME 51 and tested only on Fedora 45 with Wayland.

> ⚠️ It has not been tested on other GNOME versions, but it may work. To try it at your own risk, add your version to `shell-version` in `extensao/metadata.json` before installing, for example `["50", "51"]`.

```bash
sudo dnf install python3-gobject gtk4 libadwaita vte291-gtk4 pipewire-utils gettext
git clone https://github.com/brunosgalvao/ai-bridge-for-gnome.git
cd ai-bridge-for-gnome
./instalar.sh
```

Log out, log back in, then run:

```bash
gnome-extensions enable widget-ia@local
```

**Click** the light or press **Super+C** to open the conversation. **Right-click** for the settings. **–** hides it and it keeps running; **X** ends it.

## Uninstall

```bash
gnome-extensions disable widget-ia@local
rm -r ~/.local/share/gnome-shell/extensions/widget-ia@local
rm ~/.local/share/applications/local.WidgetIA.desktop
```

## License

[GPL-3.0-or-later](LICENSE). The AI symbols come from [lobe-icons](https://github.com/lobehub/lobe-icons) (MIT); trademarks belong to their owners, and this project is not affiliated with them.
