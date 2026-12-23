# AI Bridge for GNOME: guia completo

Extensão do GNOME: uma bolinha na barra do topo que abre o Claude Code (e outras IAs de terminal).

## Usar
- **Bolinha da barra do topo**: um clique mostra ou guarda a da área de trabalho (ou abre a conversa, conforme Configurações → Uso). Botão direito: menu.
- **Só a barra do topo** (padrão): a conversa abre presa à barra. Para ter a bolinha também na área de trabalho, desligue em Configurações → Uso → Usar só a barra do topo.
- **Tamanho na barra**: Configurações → Aparência.
- **Sons** de resposta pronta e de pedido de permissão: Configurações → Uso. Arquivos em `extensao/sons/`.
- **Velocidade** de abrir e de esconder: Configurações → Uso.
- **Clique na bolinha** ou **Super+C**: abre ou esconde a conversa; se ela estiver coberta, traz para a frente. Se alguma IA terminou ou pediu permissão, vai direto para a aba dela. Escondida, ela continua viva.
- **Clicar fora** da conversa também a esconde. Para desligar: Configurações → Uso → Esconder ao clicar fora.
- **–** esconde (a conversa continua). **X** fecha e encerra; para retomar, `/resume`.
- A conversa não aparece na dock, no Alt+Tab nem na grade de aplicativos: só pela bolinha.
- **Arrastar a bolinha**: muda de lugar, e a conversa vai junto. Para separar: Configurações → Uso → Conversa solta. **Botão direito**: configurações (tema, conexão, uso).
- **+** na conversa: nova aba. **Shift+Enter**: nova linha. **Ctrl+Shift+C**: copiar. **Ctrl+V**: colar texto, print ou arquivo.
- **Outra IA**: Configurações → Conexão → Adicionar outra IA (nome e comando de terminal).
- **Ctrl + / - / 0**: tamanho da letra. Arrastar um arquivo para dentro cola o caminho.

## Contorno da bolinha
A bolinha é translúcida, clara ou escura (Configurações → Aparência), e de tamanho fixo; só a luz do contorno muda.
- **Cor do tema, parada**: descansando.
- **Azul, variando de tom**: pensando.
- **Amarelo**: a IA parou para pedir permissão. Fica até você responder.
- **Verde**: resposta pronta. Some 6 segundos depois de você olhar.

Com várias conversas abertas, o contorno se divide: uma fatia para cada, na ordem das abas, cada uma com a sua cor.
O símbolo no meio é da IA que está pensando ou terminou; se forem várias, eles se revezam e a fatia correspondente engrossa.
Para tirar o símbolo: Configurações → Aparência.

Como cada IA avisa (função `preparar` no `widget.py`; vale só para as conversas abertas aqui):
- Claude: hooks. Antigravity: comando de título. OpenCode: `ponte-opencode.js`. Codex: título do terminal e sinal de permissão.
- As outras: o widget deduz pelo movimento da tela depois do Enter.

Símbolos em `extensao/simbolos/`, do projeto lobe-icons (lobehub). As marcas são das donas.

## Arquivos (pasta `extensao/`)
- `criatura.js`: o desenho e o movimento da bolinha.
- `extension.js`: bolinha, ícone da barra, atalho e posição da janela.
- `widget.py`: a janela da conversa. 
- `ias.json`: as IAs conhecidas (nome, comando, site). As instaladas aparecem sozinhas no botão +.
- `prefs.js`: configurações. `temas.json`: os temas.

Mudou `extension.js`? Sair da sessão e entrar de novo.
Mudou `schemas/*.xml`? Rodar `glib-compile-schemas extensao/schemas`.

Textos: em inglês no código, com `_()`. Traduções em `po/`. Mudou alguma? Rodar `./instalar.sh`.

## Desinstalar
    gnome-extensions disable widget-ia@local
    rm ~/.local/share/gnome-shell/extensions/widget-ia@local
    rm ~/.local/share/applications/local.WidgetIA.desktop
