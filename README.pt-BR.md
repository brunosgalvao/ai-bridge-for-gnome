# AI Bridge for GNOME

[English](README.md) · **Português** · [Español](README.es.md) · [日本語](README.ja.md)

![A luz pensando, esperando você e pronta](previa.png)

Uma bolinha na barra do topo do GNOME que abre o Claude Code e outras IAs de terminal, e mostra pela cor o que elas estão fazendo.

- 🔵 **Azul**: pensando
- 🟡 **Amarelo**: pediu permissão
- 🟢 **Verde**: resposta pronta

Com várias conversas abertas, o contorno se divide em uma fatia para cada uma. Um clique leva à que está chamando. Com a conversa fechada, um som discreto avisa.

## IAs

Claude Code, Google Antigravity, Codex e OpenCode avisam o próprio estado. GitHub Copilot, Grok, Qwen, Kimi, Mistral Vibe, Goose, Crush, Amp e qualquer outra que abra no terminal também funcionam, com o estado deduzido pelo movimento da tela (sem o amarelo).

Cada IA precisa estar instalada e com a sua conta. O AI Bridge só abre o programa oficial dela num terminal: não guarda senhas nem conversas. Prints colados ficam em `~/.cache/widget-ia` por 7 dias.

## Idiomas

Segue o idioma do sistema: inglês, português, espanhol, francês, alemão, italiano, russo, japonês, coreano, chinês simplificado, hindi e árabe. Em qualquer outro, aparece em inglês. As traduções foram feitas com ajuda de IA; correções são bem-vindas em [`po/`](po).

## Instalar

Feito para o GNOME 51 e testado só no Fedora 45 com Wayland.

> ⚠️ Não foi testado em outras versões do GNOME, mas pode ser que rode. Para tentar por sua conta e risco, acrescente a sua versão em `shell-version`, no arquivo `extensao/metadata.json`, antes de instalar. Por exemplo: `["50", "51"]`.

```bash
sudo dnf install python3-gobject gtk4 libadwaita vte291-gtk4 pipewire-utils gettext
git clone https://github.com/brunosgalvao/ai-bridge-for-gnome.git
cd ai-bridge-for-gnome
./instalar.sh
```

Saia da sessão, entre de novo e rode:

```bash
gnome-extensions enable widget-ia@local
```

**Clique** na bolinha ou **Super+C** abre a conversa. **Botão direito** abre as configurações. **–** esconde e ela continua; **X** encerra. Mais detalhes no [guia completo](LEIA-ME.md).

## Desinstalar

```bash
gnome-extensions disable widget-ia@local
rm -r ~/.local/share/gnome-shell/extensions/widget-ia@local
rm ~/.local/share/applications/local.WidgetIA.desktop
```

## Licença

[GPL-3.0-or-later](LICENSE). Os símbolos das IAs vêm do [lobe-icons](https://github.com/lobehub/lobe-icons) (MIT); as marcas são das respectivas empresas, sem ligação com este projeto.
