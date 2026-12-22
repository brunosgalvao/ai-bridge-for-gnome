#!/usr/bin/python3
"""AI Bridge for GNOME: Claude Code (e outras IAs de terminal) num cartão da área de trabalho."""
import gettext
import json
import os
import shlex
import shutil
import sys
import time
from pathlib import Path

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("Vte", "3.91")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk, Pango, Vte  # noqa: E402

if "--conferir" in sys.argv:  # a extensão só quer saber se os componentes existem
    sys.exit()

APP_ID = "local.WidgetIA"
AQUI = Path(__file__).resolve().parent
CASA = str(Path.home())
# Idioma do sistema; sem tradução, inglês.
_ = gettext.translation("widget-ia", AQUI / "locale", fallback=True).gettext
TEMAS = {t["id"]: t for t in json.loads((AQUI / "temas.json").read_text())}
PRINTS = Path(GLib.get_user_cache_dir()) / "widget-ia"  # prints colados, apagados após 7 dias
RECADOS = Path(GLib.get_user_runtime_dir()) / "widget-ia"  # estado das conversas, lido pela bolinha
REPOUSO, PENSANDO, PRONTO = "repouso", "pensando", "pronto"
ESPERANDO = "esperando"  # parou para pedir permissão
# Os instaladores das IAs usam pastas como ~/.local/bin e ~/.npm-global/bin.
os.environ["PATH"] = ":".join([f"{CASA}/.local/bin", os.environ.get("PATH", "/usr/bin"),
                               *sorted(str(p) for p in Path(CASA).glob(".*/bin") if p.is_dir())])
CASCA = os.environ.get("SHELL", "/bin/bash")
CATALOGO = json.loads((AQUI / "ias.json").read_text())


def instalada(programa):
    caminho = shutil.which(programa)
    # O VS Code deixa um "copilot" que só oferece instalar o verdadeiro.
    return bool(caminho) and "copilot-shim" not in os.path.realpath(caminho)


def listar_ias(ajustes):
    """(id, nome, comando) das IAs instaladas: as do ias.json e as que a pessoa adicionou."""
    ias = []
    for ia in CATALOGO:
        ias.append((ia["id"], ia["nome"], ia["comando"]))
        if ia["id"] == "claude":
            ias.append(("claude-continuar", _("Claude: continue the last conversation"), ["claude", "--continue"]))
    for nome, texto in ajustes.get_value("ias-extras").unpack():
        try:
            comando = shlex.split(texto)
        except ValueError:
            continue
        if comando:
            comando[0] = os.path.expanduser(comando[0])
            ias.append((f"extra:{nome}", nome, comando))
    ias = [ia for ia in ias if instalada(ia[2][0])]
    return ias + [("terminal", "Terminal", [CASCA])]


PALETA = ["#2a2a30", "#ff7b72", "#7ee0a1", "#f2cc60", "#79b8ff", "#d2a8ff", "#76e3ea", "#d6d6dc",
          "#6e6e78", "#ffa198", "#a5f0bf", "#f8e08e", "#a5d0ff", "#e2c5ff", "#a5f0f5", "#ffffff"]

CSS = """
window.widget-ia tabbar .box { background: none; box-shadow: none; }
window.widget-ia .topo { padding: 10px 10px 4px 18px; }
window.widget-ia .topo button { min-width: 30px; min-height: 30px; padding: 0; border-radius: 10px; }
window.widget-ia .bolinha { font-size: 15px; }
window.widget-ia .nome { font-weight: 700; }
window.widget-ia vte-terminal { padding: 6px 16px 14px 16px; }
"""


def avisos_do_claude():
    """Hooks do Claude Code que contam à bolinha o que está acontecendo."""
    def grava(estado):
        return [{"hooks": [{"type": "command", "timeout": 5,
                            "command": f'echo {estado} > "$WIDGET_IA_RECADO"'}]}]
    return json.dumps({"hooks": {
        "UserPromptSubmit": grava(PENSANDO),
        "PreToolUse": grava(PENSANDO),
        "PostToolUse": grava(PENSANDO),
        "PermissionRequest": grava(ESPERANDO),
        "Stop": grava(PRONTO),
        "StopFailure": grava(PRONTO),
        "Interrupt": grava(REPOUSO),
        "SessionEnd": grava(REPOUSO),
    }})


def avisos_do_antigravity(recado):
    """O Antigravity roda este comando a cada mudança; vale só para esta conversa."""
    return json.dumps({"title": {"type": "command", "command":
        """j=$(cat | tr -d ' '); case "$j" in *'"tool_confirmation_pending":true'*) e=esperando;; """
        """*'"agent_state":"working"'*|*'"agent_state":"tool_use"'*) e=pensando;; *) e=parada;; esac; """
        f"echo $e > {shlex.quote(str(recado))}; echo Antigravity"}})


def preparar(comando, recado):
    """Liga o aviso de estado de cada IA: devolve (comando, variáveis, como ela avisa)."""
    programa = os.path.basename(comando[0])
    if programa == "claude":
        return comando + ["--settings", avisos_do_claude()], {}, "recado"
    if programa == "agy":
        return comando + ["--settings", avisos_do_antigravity(recado)], {}, "recado"
    if programa == "opencode" and "OPENCODE_CONFIG_CONTENT" not in os.environ:
        ponte = (AQUI / "ponte-opencode.js").as_uri()
        return comando, {"OPENCODE_CONFIG_CONTENT": json.dumps({"plugin": [ponte]})}, "recado"
    if programa == "codex":
        # O título diz se está trabalhando; o sinal sonoro (mudo aqui), se pediu permissão.
        return [comando[0], "-c", 'tui.terminal_title=["status"]',
                "-c", 'tui.notifications=["approval-requested"]', "-c", 'tui.notification_method="bel"',
                "-c", 'tui.notification_condition="always"', *comando[1:]], {}, "titulo"
    return comando, {}, None if comando == [CASCA] else "movimento"


def css_do_tema(tema, opacidade, cantos):
    a = opacidade / 100
    return f"""
window.widget-ia {{
  background: linear-gradient(160deg, rgba({tema["fundo1"]},{a}), rgba({tema["fundo2"]},{a}));
  color: {tema["texto"]};
  border-radius: {cantos}px;
}}
window.widget-ia .bolinha {{ color: {tema["bolinha"]}; transition: color 300ms; }}
window.widget-ia .bolinha.pensando {{ color: #408fff; }}
window.widget-ia .bolinha.esperando {{ color: #ffb938; }}
window.widget-ia .bolinha.pronto {{ color: #38d478; }}
"""


def cor(texto):
    c = Gdk.RGBA()
    c.parse(texto)
    return c


class Aba(Vte.Terminal):
    contador = 0

    def __init__(self, ia, comando, pasta, ao_mudar):
        super().__init__(hexpand=True, vexpand=True)
        self.ia = ia
        self.simbolo = next((c["id"] for c in CATALOGO if c["comando"][0] == os.path.basename(comando[0])), ia)
        self.pasta = pasta
        self.estado = REPOUSO
        self.vista = False  # a pessoa já olhou esta aba desde a última mudança
        self.ao_mudar = ao_mudar
        self.enviou = self.ultima = 0
        Aba.contador += 1
        self.recado = RECADOS / f"aba-{Aba.contador}"
        self.recado.write_text(REPOUSO)
        self.comando, self.extras, avisa = preparar(comando, self.recado)
        self.e_claude = os.path.basename(comando[0]) == "claude"
        if avisa == "recado":
            self.vigia = Gio.File.new_for_path(str(self.recado)).monitor_file(
                Gio.FileMonitorFlags.NONE, None)
            self.vigia.connect("changed", self._chegou_recado)
        elif avisa == "titulo":
            self.connect("window-title-changed", self._mudou_titulo)
            self.connect("bell", lambda *_: self.mudar(ESPERANDO))
        elif avisa == "movimento":
            # Esta IA não avisa: enquanto a tela se mexe depois do Enter, está pensando.
            self.connect("contents-changed", self._mexeu)
        self.connect("commit", self._respondeu)
        self.encerrado = False
        self.set_clear_background(False)  # deixa o fundo do cartão aparecer
        self.set_cursor_shape(Vte.CursorShape.IBEAM)
        self.set_scrollback_lines(10000)
        self.set_mouse_autohide(True)
        self.set_allow_hyperlink(True)
        self.set_audible_bell(False)
        self.connect("child-exited", self._saiu)

        teclas = Gtk.EventControllerKey(propagation_phase=Gtk.PropagationPhase.CAPTURE)
        teclas.connect("key-pressed", self._tecla)
        self.add_controller(teclas)

        clique = Gtk.GestureClick(propagation_phase=Gtk.PropagationPhase.CAPTURE)
        clique.connect("pressed", self._clique)
        self.add_controller(clique)

        soltar = Gtk.DropTarget.new(Gdk.FileList, Gdk.DragAction.COPY)
        soltar.connect("drop", self._soltou)
        self.add_controller(soltar)
        self.abrir()

    def vestir(self, tema, fonte):
        self.set_font(Pango.FontDescription(fonte))
        self.set_colors(cor(tema["texto"]), cor("rgba(0,0,0,0)"), [cor(c) for c in PALETA])
        self.set_color_cursor(cor(tema["destaque"]))

    def mudar(self, estado):
        if estado != self.estado:
            self.estado = estado
            self.vista = False
            self.ao_mudar()

    def _chegou_recado(self, _m, _f, _o, tipo):
        if tipo == Gio.FileMonitorEvent.CHANGES_DONE_HINT:
            estado = self.recado.read_text().strip()
            if estado in (REPOUSO, PENSANDO, ESPERANDO, PRONTO):
                self.mudar(estado)
            elif estado == "parada":
                self._terminou()

    def _terminou(self):
        # Parar só é novidade para quem estava trabalhando.
        if self.estado in (PENSANDO, ESPERANDO):
            self.mudar(PRONTO)

    def _mudou_titulo(self, *_):
        """O Codex escreve o próprio estado no título: Ready, Working, Thinking..."""
        titulo = (self.get_window_title() or "").strip()
        if titulo in ("", "Starting"):
            return
        if titulo == "Ready":
            self._terminou()
        elif self.estado != ESPERANDO:
            self.mudar(PENSANDO)

    def _respondeu(self, _term, texto, _n):
        # As setas só passeiam pelas opções; as outras teclas respondem.
        if self.estado == ESPERANDO and (texto == "\x1b" or not texto.startswith("\x1b")):
            self.mudar(PENSANDO)

    def _mexeu(self, *_):
        agora = time.monotonic()
        self.ultima = agora
        if self.enviou and self.estado != PENSANDO and agora - self.enviou > 1.5:
            self.mudar(PENSANDO)
            GLib.timeout_add(500, self._parou)

    def _parou(self):
        if self.estado != PENSANDO:
            return False
        if time.monotonic() - self.ultima < 3:
            return True
        self.enviou = 0
        self.mudar(PRONTO)
        return False

    def abrir(self):
        self.encerrado = False
        # Sem isto o Claude acharia que está dentro de outro Claude Code.
        env = [f"{k}={v}" for k, v in os.environ.items()
               if k != "CLAUDECODE" and not k.startswith("CLAUDE_CODE_")]
        env += ["COLORTERM=truecolor", f"WIDGET_IA_RECADO={self.recado}"]
        env += [f"{k}={v}" for k, v in self.extras.items()]
        self.spawn_async(Vte.PtyFlags.DEFAULT, self.pasta, self.comando, env,
                         GLib.SpawnFlags.SEARCH_PATH, None, None, -1, None, self._abriu)

    def _abriu(self, _term, pid, erro):
        if pid == -1 or erro:
            self._aviso(_("Could not open: %s") % (erro.message if erro else self.comando[0]))

    def _saiu(self, *_):
        self._aviso(_("Conversation ended."))

    def _aviso(self, texto):
        self.encerrado = True
        self.enviou = 0
        self.mudar(REPOUSO)
        self.feed(f"\r\n  {texto} {_('Press Enter to open it again.')}\r\n".encode())

    def _tecla(self, _c, tecla, _cod, estado):
        ctrl = estado & Gdk.ModifierType.CONTROL_MASK
        shift = estado & Gdk.ModifierType.SHIFT_MASK
        enter = tecla in (Gdk.KEY_Return, Gdk.KEY_KP_Enter)
        if self.encerrado:
            if enter:
                self.reset(True, True)
                self.abrir()
            return enter
        if enter and not shift:
            self.enviou = time.monotonic()
        if enter and shift:
            self.feed_child(b"\x1b\r")  # nova linha no Claude Code
        elif ctrl and shift and tecla in (Gdk.KEY_C, Gdk.KEY_c):
            self.copy_clipboard_format(Vte.Format.TEXT)
        elif ctrl and tecla in (Gdk.KEY_V, Gdk.KEY_v):
            self._colar()
        elif ctrl and tecla in (Gdk.KEY_plus, Gdk.KEY_equal, Gdk.KEY_KP_Add):
            self.set_font_scale(min(self.get_font_scale() * 1.1, 3))
        elif ctrl and tecla in (Gdk.KEY_minus, Gdk.KEY_KP_Subtract):
            self.set_font_scale(max(self.get_font_scale() / 1.1, 0.5))
        elif ctrl and tecla in (Gdk.KEY_0, Gdk.KEY_KP_0):
            self.set_font_scale(1)
        else:
            return False
        return True

    def _colar(self):
        area = self.get_clipboard()
        tipos = area.get_formats()
        if tipos.contain_gtype(Gdk.FileList):
            area.read_value_async(Gdk.FileList, GLib.PRIORITY_DEFAULT, None, self._colou_arquivos)
        elif tipos.contain_gtype(Gdk.Texture) and not tipos.contain_gtype(str):
            area.read_texture_async(None, self._colou_imagem)
        else:
            self.paste_clipboard()

    def _colou_arquivos(self, area, res):
        try:
            self._soltou(None, area.read_value_finish(res), 0, 0)
        except GLib.Error:
            self.paste_clipboard()

    def _colou_imagem(self, area, res):
        # A IA recebe o caminho do arquivo e abre a imagem por ele.
        try:
            imagem = area.read_texture_finish(res)
            PRINTS.mkdir(parents=True, exist_ok=True, mode=0o700)
            destino = PRINTS / f"print-{time.time_ns()}.png"
            if not imagem.save_to_png(str(destino)):
                raise OSError("não consegui salvar a imagem")
        except (GLib.Error, OSError) as erro:
            print("Colar print:", erro, file=sys.stderr)
            return
        self.paste_text(f"{shlex.quote(str(destino))} ")
        self.grab_focus()

    def _clique(self, gesto, _n, x, y):
        link = self.check_hyperlink_at(x, y)
        if link and gesto.get_current_event_state() & Gdk.ModifierType.CONTROL_MASK:
            gesto.set_state(Gtk.EventSequenceState.CLAIMED)
            Gtk.UriLauncher.new(link).launch(self.get_root(), None, None)

    def _soltou(self, _alvo, lista, _x, _y):
        caminhos = [f.get_path() for f in lista.get_files() if f.get_path()]
        self.paste_text(" ".join(shlex.quote(c) for c in caminhos) + " ")
        self.grab_focus()
        return True


class Janela(Adw.ApplicationWindow):
    def __init__(self, app, ajustes):
        _x, _y, larg, alt = ajustes.get_value("posicao").unpack()
        super().__init__(application=app, title="AI Bridge for GNOME", default_width=larg, default_height=alt)
        self.set_size_request(360, 300)
        self.ajustes = ajustes
        self.visto = 0
        self.antes = {}  # estado de cada aba na última contagem
        self.css = Gtk.CssProvider()
        Gtk.StyleContext.add_provider_for_display(
            self.get_display(), self.css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION + 1)
        self.add_css_class("widget-ia")

        self.abas = Adw.TabView(vexpand=True)
        self.abas.connect("notify::selected-page", self._trocou)
        self.abas.connect("close-page", self._fechou)

        topo = Gtk.Box(spacing=8, css_classes=["topo"])
        self.sinal = Gtk.Label(label="●", css_classes=["bolinha"])
        topo.append(self.sinal)
        self.nome = Gtk.Label(label="Claude", css_classes=["nome"], xalign=0, hexpand=True)
        topo.append(self.nome)

        menu = Gio.Menu()
        self.menu_ias = Gio.Menu()
        self.ias = []
        self._atualizar_ias()
        ajustes.connect("changed::ias-extras", self._atualizar_ias)
        menu.append_section(_("Open in a new tab"), self.menu_ias)
        fim = Gio.Menu()
        fim.append(_("Settings"), "win.configurar")
        menu.append_section(None, fim)
        topo.append(Gtk.MenuButton(icon_name="list-add-symbolic", menu_model=menu,
                                   tooltip_text=_("New tab"), css_classes=["flat"]))

        esconder = Gtk.Button(icon_name="window-minimize-symbolic", css_classes=["flat"],
                              tooltip_text=_("Hide into the ball"))
        esconder.connect("clicked", lambda *_: self.set_visible(False))
        topo.append(esconder)
        fechar = Gtk.Button(icon_name="window-close-symbolic", css_classes=["flat"],
                            tooltip_text=_("Close and end the conversations"))
        fechar.connect("clicked", lambda *_: self.close())
        topo.append(fechar)

        nova = Gio.SimpleAction.new("nova", GLib.VariantType.new("s"))
        nova.connect("activate", lambda _a, v: self.nova(v.get_string()))
        self.add_action(nova)
        configurar = Gio.SimpleAction.new("configurar", None)
        configurar.connect("activate", lambda *_: Gio.Subprocess.new(
            ["gnome-extensions", "prefs", "widget-ia@local"], Gio.SubprocessFlags.NONE))
        self.add_action(configurar)

        caixa = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        caixa.append(Gtk.WindowHandle(child=topo))
        caixa.append(Adw.TabBar(view=self.abas, autohide=True))
        caixa.append(self.abas)
        self.set_content(caixa)
        self.vestir()
        for chave in ("tema", "opacidade", "cantos", "fonte"):
            ajustes.connect(f"changed::{chave}", lambda *_: self.vestir())
        self.nova(self.inicial())
        self.contar()
        self.connect("notify::is-active", self._ativou)

    def _atualizar_ias(self, *_):
        ias = listar_ias(self.ajustes)
        if ias == self.ias:
            return
        self.ias = ias
        self.menu_ias.remove_all()
        for ia, nome, _comando in ias:
            item = Gio.MenuItem.new(nome, None)
            item.set_action_and_target_value("win.nova", GLib.Variant("s", ia))
            self.menu_ias.append_item(item)

    def _ativou(self, *_):
        if self.is_active():
            self._atualizar_ias()  # pode ter instalado outra agora
            self.contar()
            self._focar()
        self._marcar_visto()

    def contar(self):
        """Junta o estado das abas e conta à bolinha."""
        abas = [self.abas.get_nth_page(i).get_child() for i in range(self.abas.get_n_pages())]
        self._avisar_com_som(abas)
        atual = self.abas.get_selected_page()
        for i, aba in enumerate(abas):
            pagina = self.abas.get_nth_page(i)
            pagina.set_loading(aba.estado == PENSANDO)
            pagina.set_needs_attention(aba.estado in (PRONTO, ESPERANDO) and pagina != atual)
        estado = atual.get_child().estado if atual else REPOUSO
        for e in (PENSANDO, ESPERANDO, PRONTO):
            (self.sinal.add_css_class if e == estado else self.sinal.remove_css_class)(e)
        self._marcar_visto()
        chama = self._quem_chama()
        # Uma fatia do contorno da bolinha para cada conversa com IA, na ordem das abas.
        (RECADOS / "conversas").write_text(json.dumps([
            {"id": a.recado.name, "ia": a.simbolo, "estado": a.estado, "chama": a is chama}
            for a in abas if a.ia != "terminal"]))

    def _avisar_com_som(self, abas):
        antes, self.antes = self.antes, {a.recado.name: a.estado for a in abas}
        # Um som só por vez; o pedido de permissão tem preferência.
        for estado, chave in ((ESPERANDO, "som-esperando"), (PRONTO, "som-pronto")):
            if any(a.estado == estado and antes.get(a.recado.name, estado) != estado for a in abas):
                som = AQUI / "sons" / f"{self.ajustes.get_string(chave)}.wav"
                longe = not self.get_visible() or not self.ajustes.get_boolean("som-so-fechada")
                if self.ajustes.get_boolean("sons") and longe and som.exists() and shutil.which("pw-play"):
                    # Canal próprio: o dos sons do sistema pode estar mudo.
                    volume = self.ajustes.get_int("som-volume") / 100
                    Gio.Subprocess.new(["pw-play", "--media-role=AIBridge", f"--volume={volume}", str(som)],
                                       Gio.SubprocessFlags.STDERR_SILENCE)
                return

    def _quem_chama(self):
        """A aba que pede atenção e a pessoa ainda não olhou: permissão primeiro, resposta depois."""
        abas = [self.abas.get_nth_page(i).get_child() for i in range(self.abas.get_n_pages())]
        for estado in (ESPERANDO, PRONTO):
            for aba in abas:
                if aba.estado == estado and not aba.vista:
                    return aba
        return None

    def atender(self):
        aba = self._quem_chama()
        if aba:
            self.abas.set_selected_page(self.abas.get_page(aba))

    def _marcar_visto(self):
        # O verde fica até a pessoa olhar a resposta por alguns segundos.
        if self.visto:
            GLib.source_remove(self.visto)
            self.visto = 0
        pagina = self.abas.get_selected_page()
        if not (self.is_active() and pagina):
            return
        pagina.get_child().vista = True
        if pagina.get_child().estado == PRONTO:
            self.visto = GLib.timeout_add(6000, self._viu, pagina.get_child())

    def _viu(self, aba):
        self.visto = 0
        if aba.estado == PRONTO:
            aba.mudar(REPOUSO)
        return False

    def inicial(self):
        ia = self.ajustes.get_string("ia-inicial")
        if ia == "claude" and self.ajustes.get_boolean("continuar-conversa"):
            return "claude-continuar"
        return ia

    def tema(self):
        return TEMAS.get(self.ajustes.get_string("tema"), TEMAS["grafite"])

    def vestir(self):
        self.css.load_from_string(css_do_tema(
            self.tema(), self.ajustes.get_int("opacidade"), self.ajustes.get_int("cantos")))
        for i in range(self.abas.get_n_pages()):
            self.abas.get_nth_page(i).get_child().vestir(
                self.tema(), self.ajustes.get_string("fonte"))

    def nova(self, ia):
        nome, comando = next(((n, c) for i, n, c in self.ias if i == ia), self.ias[0][1:])
        modelo = self.ajustes.get_string("modelo-claude")
        if comando[0] == "claude" and modelo:
            comando = comando + ["--model", modelo]
        pasta = self.ajustes.get_string("pasta")
        aba = Aba(ia, comando, pasta if os.path.isdir(pasta) else CASA, self.contar)
        aba.vestir(self.tema(), self.ajustes.get_string("fonte"))
        pagina = self.abas.append(aba)
        pagina.set_title("Claude" if ia == "claude-continuar" else nome)
        self.abas.set_selected_page(pagina)
        self.nome.set_label(pagina.get_title())
        self._focar()

    def _focar(self):
        pagina = self.abas.get_selected_page()
        if pagina:
            pagina.get_child().grab_focus()

    def _trocou(self, *_):
        pagina = self.abas.get_selected_page()
        if pagina:
            self.nome.set_label(pagina.get_title() or "Claude")
            self._focar()
            self.contar()

    def _fechou(self, visao, pagina):
        visao.close_page_finish(pagina, True)
        if visao.get_n_pages() == 0:
            self.nova(self.inicial())
        self.contar()
        return True


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID)

    def do_startup(self):
        Adw.Application.do_startup(self)
        self.get_style_manager().set_color_scheme(Adw.ColorScheme.FORCE_DARK)
        RECADOS.mkdir(parents=True, exist_ok=True, mode=0o700)
        for velho in PRINTS.glob("print-*.png"):
            if time.time() - velho.stat().st_mtime > 7 * 86400:
                velho.unlink(missing_ok=True)
        css = Gtk.CssProvider()
        css.load_from_string(CSS)
        Gtk.StyleContext.add_provider_for_display(
            Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        fonte = Gio.SettingsSchemaSource.new_from_directory(
            str(AQUI / "schemas"), Gio.SettingsSchemaSource.get_default(), False)
        esquema = fonte.lookup("org.gnome.shell.extensions.widget-ia", True)
        self.ajustes = Gio.Settings.new_full(esquema, None, None)
        # A bolinha pede para esconder: a janela some, as conversas continuam.
        esconder = Gio.SimpleAction.new("esconder", None)
        esconder.connect("activate", lambda *_: [j.set_visible(False) for j in self.get_windows()])
        self.add_action(esconder)
        atender = Gio.SimpleAction.new("atender", None)
        atender.connect("activate", lambda *_: [j.atender() for j in self.get_windows() if isinstance(j, Janela)])
        self.add_action(atender)

    def do_activate(self):
        janelas = [j for j in self.get_windows() if isinstance(j, Janela)]
        if janelas:
            janelas[0].atender()
        (janelas[0] if janelas else Janela(self, self.ajustes)).present()


if __name__ == "__main__":
    sys.exit(App().run(sys.argv))
