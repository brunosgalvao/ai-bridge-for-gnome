import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Criatura} from './criatura.js';

const APP_ID = 'local.WidgetIA';
const INSTALAR = 'sudo dnf install python3-gobject gtk4 libadwaita vte291-gtk4 pipewire-utils';
const MARGEM = 24;
const FOLGA = 12;
const FOLGA_BARRA = 4;
const ARRASTO_MINIMO = 6;
const BOTOES = Clutter.ModifierType.BUTTON1_MASK | Clutter.ModifierType.BUTTON2_MASK | Clutter.ModifierType.BUTTON3_MASK;

// Só abre sozinho uma vez por sessão, não a cada desbloqueio de tela.
let jaAbriu = false;
// Bloquear a tela religa a extensão: a escolha da sessão continua valendo.
let bolinhaVisivel = null;

export default class WidgetIA extends Extension {
    enable() {
        this.initTranslations('widget-ia');
        this._settings = this.getSettings();
        this._win = null;
        const [, dados] = this.dir.get_child('temas.json').load_contents(null);
        this._temas = JSON.parse(new TextDecoder().decode(dados));

        // O widget.py escreve aqui: as conversas abertas e se cada uma está em repouso, pensando ou pronto.
        const pasta = `${GLib.get_user_runtime_dir()}/widget-ia`;
        GLib.mkdir_with_parents(pasta, 0o700);
        this._arquivoEstado = Gio.File.new_for_path(`${pasta}/conversas`);
        this._vigia = this._arquivoEstado.monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._vigia.connect('changed', (_m, _f, _o, tipo) => {
            if (tipo !== Gio.FileMonitorEvent.CHANGED)
                this._lerEstado();
        });

        // Escondida, a conversa não tem janela, mas o programa continua vivo.
        this._vivo = false;
        this._escondendo = null;
        this._nome = Gio.bus_watch_name(Gio.BusType.SESSION, APP_ID, Gio.BusNameWatcherFlags.NONE,
            () => this._mudouVida(true), () => this._mudouVida(false));

        bolinhaVisivel ??= this._settings.get_boolean('bolinha-no-inicio');
        if (bolinhaVisivel && !this._soNaBarra())
            this._criarBolinha();
        this._criarBarra();

        global.display.connectObject(
            'window-created', (_d, win) => this._novaJanela(win),
            'notify::focus-window', () => this._mudouFoco(),
            'grab-op-end', (_d, win) => this._guardar(win), this);
        global.window_manager.connectObject(
            'map', (_wm, actor) => this._sairDaBolinha(actor),
            'destroy', (_wm, actor) => this._entrarNaBolinha(actor), this);
        global.stage.connectObject('captured-event', (_s, ev) => {
            if ((ev.type() === Clutter.EventType.BUTTON_PRESS || ev.type() === Clutter.EventType.TOUCH_BEGIN) &&
                this._ficaFora(global.stage.get_event_actor(ev)))
                this._clicouFora();
            return Clutter.EVENT_PROPAGATE;
        }, this);
        Main.layoutManager.connectObject('monitors-changed',
            () => this._posicionarBolinha(), this);
        for (const chave of ['tema', 'tamanho-bolinha', 'tamanho-barra', 'bolinha-escura', 'simbolo-da-ia'])
            this._settings.connectObject(`changed::${chave}`, () => this._vestirBolinha(), this);
        this._settings.connectObject(
            'changed::bolinha-sempre-visivel', () => this._bolinha && this._criarBolinha(),
            'changed::posicao-bolinha', () => this._posicionarBolinha(),
            'changed::conversa-solta', () => this._acompanhar(),
            'changed::icone-na-barra', () => this._criarBarra(),
            'changed::so-na-barra', () => this._mudarModo(), this);

        Main.wm.addKeybinding('atalho', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL, () => this._alternar());

        // Ao desbloquear a tela a extensão religa e a janela já existe.
        for (const actor of global.get_window_actors())
            this._adotar(actor.meta_window);
        this._lerEstado();
        if (!jaAbriu && !this._win && this._settings.get_boolean('abrir-com-sistema'))
            this._abrir();
        jaAbriu = true;
    }

    disable() {
        Main.wm.removeKeybinding('atalho');
        if (this._conferencia)
            GLib.source_remove(this._conferencia);
        this._conferencia = 0;
        if (this._espera)
            GLib.source_remove(this._espera);
        this._espera = 0;
        global.display.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        global.stage.disconnectObject(this);
        Gio.bus_unwatch_name(this._nome);
        this._foto?.destroy();
        Main.layoutManager.disconnectObject(this);
        this._settings.disconnectObject(this);
        this._vigia.cancel();
        this._vigia = null;
        this._arquivoEstado = null;
        this._soltarBolinha();
        this._bolinha?.destroy();
        this._bolinha = null;
        this._botao?.destroy();
        this._botao = null;
        this._mini = null;
        if (this._tarefa)
            GLib.source_remove(this._tarefa);
        this._tarefa = 0;
        this._win?.disconnectObject(this);
        this._win = null;
        this._temas = null;
        this._settings = null;
    }

    // ---- bolinha ----

    _criarBolinha() {
        this._soltarBolinha();
        this._bolinha?.destroy();
        this._bolinha = new Criatura();
        this._bolinha.connect('notify::hover', b => b.ease({
            scale_x: b.hover ? 1.1 : 1, scale_y: b.hover ? 1.1 : 1,
            duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        }));
        this._bolinha.connect('button-press-event', (_b, ev) => this._apertou(ev));
        this._bolinha.connect('motion-event', (_b, ev) => this._moveu(ev));
        this._bolinha.connect('button-release-event', () => this._largou());

        if (this._settings.get_boolean('bolinha-sempre-visivel'))
            Main.layoutManager.addTopChrome(this._bolinha, {trackFullscreen: true});
        else
            Main.layoutManager._backgroundGroup.add_child(this._bolinha);
        this._vestirBolinha();
        this._lerEstado();
    }

    _lerEstado() {
        let conversas = [];
        try {
            if (this._vivo)
                conversas = JSON.parse(new TextDecoder().decode(this._arquivoEstado.load_contents(null)[1]));
        } catch {
            // Ainda não há conversa.
        }
        // Alguma conversa terminou ou pediu permissão e ainda não foi vista?
        this._chama = conversas.some(c => c.chama);
        for (const b of [this._bolinha, this._mini]) {
            if (b)
                b.conversas = conversas;
        }
    }

    _vestirBolinha() {
        const id = this._settings.get_string('tema');
        const t = this._temas.find(x => x.id === id) ?? this._temas[0];
        const n = this._settings.get_int('tamanho-bolinha');
        this._bolinha?.set_size(n, n);
        const barra = this._settings.get_int('tamanho-barra');
        this._mini?.set_size(barra, barra);
        for (const b of [this._bolinha, this._mini]) {
            if (b) {
                b.corDescanso = t.bolinha;
                b.escura = this._settings.get_boolean('bolinha-escura');
                b.simbolos = this._settings.get_boolean('simbolo-da-ia') ? `${this.path}/simbolos` : null;
            }
        }
        this._posicionarBolinha();
    }

    _area(x, y) {
        const i = Main.layoutManager.monitors.findIndex(m =>
            x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height);
        return Main.layoutManager.getWorkAreaForMonitor(
            i >= 0 ? i : Main.layoutManager.primaryIndex);
    }

    _posicionarBolinha() {
        if (!Main.layoutManager.primaryMonitor)
            return;
        if (!this._bolinha) {
            this._acompanhar();
            return;
        }
        const n = this._settings.get_int('tamanho-bolinha');
        let [x, y] = this._settings.get_value('posicao-bolinha').deepUnpack();
        const a = this._area(x, y);
        if (x < 0) {
            x = a.x + a.width - n - MARGEM;
            y = a.y + a.height - n - MARGEM;
        }
        this._bolinha.set_position(
            Math.max(a.x, Math.min(x, a.x + a.width - n)),
            Math.max(a.y, Math.min(y, a.y + a.height - n)));
        this._acompanhar();
        const pai = this._bolinha.get_parent();
        if (pai === Main.layoutManager._backgroundGroup)
            pai.set_child_above_sibling(this._bolinha, null);
    }

    _apertou(ev) {
        if (ev.get_button() === Clutter.BUTTON_SECONDARY) {
            this.openPreferences();
            return Clutter.EVENT_STOP;
        }
        if (ev.get_button() !== Clutter.BUTTON_PRIMARY || this._arrasto)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = ev.get_coords();
        this._arrasto = {
            x, y, bx: this._bolinha.x, by: this._bolinha.y, moveu: false,
            grab: global.stage.grab(this._bolinha),
        };
        return Clutter.EVENT_STOP;
    }

    _moveu(ev) {
        const a = this._arrasto;
        if (!a)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = ev.get_coords();
        a.moveu ||= Math.hypot(x - a.x, y - a.y) > ARRASTO_MINIMO;
        if (a.moveu)
            this._bolinha.set_position(Math.round(a.bx + x - a.x), Math.round(a.by + y - a.y));
        if (a.moveu)
            this._acompanhar();
        return Clutter.EVENT_STOP;
    }

    _largou() {
        const a = this._arrasto;
        if (!a)
            return Clutter.EVENT_PROPAGATE;
        this._soltarBolinha();
        if (a.moveu) {
            this._settings.set_value('posicao-bolinha', new GLib.Variant('(ii)',
                [Math.max(0, this._bolinha.x), Math.max(0, this._bolinha.y)]));
        } else {
            this._alternar();
        }
        return Clutter.EVENT_STOP;
    }

    _soltarBolinha() {
        this._arrasto?.grab.dismiss();
        this._arrasto = null;
    }

    // Velocidade de 1 a 10 nas configurações; 10 é sem animação.
    _duracao(qual) {
        return (10 - this._settings.get_int(`velocidade-${qual}`)) * 50;
    }

    // Neste modo a bolinha da área de trabalho nunca existe e a conversa fica presa à barra.
    _soNaBarra() {
        return this._settings.get_boolean('so-na-barra');
    }

    _solta() {
        return this._settings.get_boolean('conversa-solta') && !this._soNaBarra();
    }

    _mudarModo() {
        if (this._soNaBarra()) {
            this._soltarBolinha();
            this._bolinha?.destroy();
            this._bolinha = null;
        } else if (bolinhaVisivel && !this._bolinha) {
            this._criarBolinha();
        }
        this._criarBarra();
    }

    // Faz a bolinha da área de trabalho aparecer ou sumir.
    _mostrarBolinha(sim) {
        bolinhaVisivel = sim;
        if (sim) {
            this._criarBolinha();
            this._bolinha?.set_scale(0, 0);
            this._bolinha?.ease({
                scale_x: 1, scale_y: 1,
                duration: 200, mode: Clutter.AnimationMode.EASE_OUT_BACK,
            });
            return;
        }
        // A conversa aberta entra na bolinha antes de ela sumir.
        if (this._win && !this._win.minimized)
            this._esconder();
        const b = this._bolinha;
        this._soltarBolinha();
        this._bolinha = null;
        b?.ease({
            scale_x: 0, scale_y: 0, delay: this._duracao('esconder'),
            duration: 150, mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onStopped: () => b.destroy(),
        });
    }

    // ---- bolinha da barra ----

    _criarBarra() {
        this._botao?.destroy();
        this._botao = null;
        this._mini = null;
        if (this._soNaBarra() || this._settings.get_boolean('icone-na-barra')) {
            this._botao = new PanelMenu.Button(0.5, 'AI Bridge for GNOME');
            this._mini = new Criatura(true);
            this._mini.set({
                reactive: false,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._botao.add_child(this._mini);
            // O lugar na barra só é conhecido depois de desenhada.
            this._mini.connect('notify::allocation', () => {
                if (this._bolinha || this._tarefa)
                    return;
                this._tarefa = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    this._tarefa = 0;
                    if (this._mini && !this._bolinha)
                        this._acompanhar();
                    return GLib.SOURCE_REMOVE;
                });
            });

            const menu = this._botao.menu;
            menu.addAction(_('Open or hide the conversation'), () => this._alternar());
            if (!this._soNaBarra())
                menu.addAction(_('Show or put away the ball'), () => this._mostrarBolinha(!this._bolinha));
            menu.addAction(_('Settings'), () => this.openPreferences());

            // O botão da barra abriria o menu em qualquer clique; aqui, só no direito.
            this._botao._clickGesture.set_enabled(false);
            const clique = new Clutter.ClickGesture();
            clique.connect('recognize', () => {
                if (clique.get_button() === Clutter.BUTTON_SECONDARY)
                    menu.toggle();
                else if (this._soNaBarra() || this._settings.get_string('clique-na-barra') === 'conversa')
                    this._alternar();
                else
                    this._mostrarBolinha(!this._bolinha);
            });
            this._botao.add_action(clique);
            Main.panel.addToStatusArea(this.uuid, this._botao);
        }
        // Sem a da barra, a da área de trabalho é a única porta de entrada.
        if (!this._botao && !this._bolinha)
            this._criarBolinha();
        this._vestirBolinha();
        this._lerEstado();
    }

    // De onde a conversa sai: a bolinha da área de trabalho ou, sem ela, a da barra.
    _ancora() {
        const b = this._bolinha;
        if (b)
            return {x: Math.round(b.x), y: Math.round(b.y), width: b.width, height: b.height};
        const [x, y] = this._mini.get_transformed_position();
        return {
            x: Math.round(x), y: Math.round(y),
            width: this._mini.width, height: this._mini.height, naBarra: true,
        };
    }

    // ---- janela da conversa ----

    // Presa, a conversa aberta segue a bolinha.
    _acompanhar() {
        if (this._win && !this._win.minimized && !this._solta())
            this._posicionar();
    }

    _abrir() {
        const cmd = `/usr/bin/python3 ${GLib.shell_quote(`${this.path}/widget.py`)}`;
        try {
            Gio.AppInfo.create_from_commandline(cmd, 'AI Bridge for GNOME', Gio.AppInfoCreateFlags.NONE)
                .launch([], global.create_app_launch_context(0, -1));
        } catch {
            this._avisarFalta();
            return;
        }
        // Não abriu? Só então confere se falta algum componente do sistema.
        if (this._conferencia)
            return;
        this._conferencia = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3, () => {
            this._conferencia = 0;
            if (!this._vivo) {
                const proc = Gio.Subprocess.new(['/usr/bin/python3', `${this.path}/widget.py`, '--conferir'],
                    Gio.SubprocessFlags.STDERR_SILENCE);
                proc.wait_async(null, () => {
                    if (!proc.get_successful() && this._settings)
                        this._avisarFalta();
                });
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _avisarFalta() {
        const source = MessageTray.getSystemSource();
        const aviso = new MessageTray.Notification({
            source,
            title: _('A component is missing to open the conversation'),
            body: _('On Fedora, run this in the terminal: %s').replace('%s', INSTALAR),
            iconName: 'dialog-warning-symbolic',
            urgency: MessageTray.Urgency.CRITICAL,
        });
        aviso.addAction(_('Copy command'), () =>
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, INSTALAR));
        source.addNotification(aviso);
    }

    _mudouVida(vivo) {
        this._vivo = vivo;
        this._lerEstado();
    }

    _pedir(metodo, dados, falhou = null) {
        Gio.DBus.session.call(APP_ID, `/${APP_ID.replaceAll('.', '/')}`,
            'org.freedesktop.Application', metodo, dados, null,
            Gio.DBusCallFlags.NO_AUTO_START, 5000, null, (con, res) => {
                try {
                    con.call_finish(res);
                } catch (e) {
                    if (falhou)
                        falhou();
                    else
                        console.warn(`AI Bridge: ${e.message}`);
                }
            });
    }

    // Centro da bolinha dentro de um retângulo, em frações dele.
    _pivo(x, y, w, h) {
        const b = this._ancora();
        return [(b.x + b.width / 2 - x) / w, (b.y + b.height / 2 - y) / h];
    }

    // Troca a animação comum de abrir por uma que cresce a partir da bolinha.
    _sairDaBolinha(actor) {
        const win = actor.meta_window;
        if (win.get_wm_class() !== APP_ID || win.get_transient_for())
            return;
        this._adotar(win);
        win.activate(global.get_current_time());
        actor.remove_all_transitions();
        this._foto?.destroy();
        const duracao = this._duracao('abrir');
        if (!St.Settings.get().enable_animations || !duracao)
            return;
        // O actor ainda não chegou ao lugar: a conta usa o lugar final, com a sombra.
        const [fr, bf] = [win.get_frame_rect(), win.get_buffer_rect()];
        const [x, y, w, h] = this._lugar;
        actor.set_pivot_point(...this._pivo(
            x - (fr.x - bf.x), y - (fr.y - bf.y),
            w + bf.width - fr.width, h + bf.height - fr.height));
        // Nasce do tamanho da bolinha e já visível, para o olho ver de onde ela sai.
        const inicio = this._ancora().width / Math.max(w, h);
        actor.set({opacity: 255, scale_x: inicio, scale_y: inicio});

        // Só começa a crescer depois do primeiro quadro na tela; senão o início se perde.
        let espera = 0;
        const crescer = () => {
            if (espera)
                GLib.source_remove(espera);
            espera = 0;
            actor.disconnectObject(this);
            if (this._win !== win || this._escondendo === win)
                return;
            actor.ease({
                scale_x: 1, scale_y: 1,
                duration: duracao, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                onStopped: () => {
                    actor.set_scale(1, 1);
                    actor.set_pivot_point(0, 0);
                },
            });
        };
        actor.connectObject('first-frame', crescer, 'destroy', () => {
            if (espera)
                GLib.source_remove(espera);
            espera = 0;
        }, this);
        espera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
            espera = 0;
            crescer();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Quem encolhe até a bolinha é uma foto da janela, para não esperar o programa.
    _encolher(actor) {
        const duracao = this._duracao('esconder');
        if (!St.Settings.get().enable_animations || !actor.visible || !duracao)
            return;
        const foto = actor.paint_to_content(null);
        if (!foto)
            return;
        const [x, y, w, h] = [actor.x, actor.y, actor.width, actor.height];
        this._foto?.destroy();
        const f = new Clutter.Actor({content: foto, x, y, width: w, height: h});
        this._foto = f;
        f.connect('destroy', () => {
            if (this._foto === f)
                this._foto = null;
        });
        Main.layoutManager.uiGroup.insert_child_above(f, global.window_group);
        f.set_pivot_point(...this._pivo(x, y, w, h));
        const fim = this._ancora().width / w;
        f.ease({
            opacity: 0, scale_x: fim, scale_y: fim,
            duration: duracao, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => f.destroy(),
        });
    }

    _entrarNaBolinha(actor) {
        const win = actor.meta_window;
        if (win.get_wm_class() !== APP_ID || win.get_transient_for())
            return;
        // Se a foto já está encolhendo, foi a bolinha que mandou esconder.
        if (this._escondendo !== win)
            this._encolher(actor);
        this._escondendo = null;
        actor.remove_all_transitions();
        actor.hide();
    }

    // Sem isto, a animação padrão do GNOME atropela a da bolinha.
    _pularAnimacaoPadrao(win) {
        const actor = win.get_compositor_private();
        if (actor && win.get_wm_class() === APP_ID && !win.get_transient_for())
            Main.wm.skipNextEffect(actor);
    }

    _novaJanela(win) {
        this._pularAnimacaoPadrao(win);
        win.connectObject('notify::wm-class', () => this._pularAnimacaoPadrao(win), this);
        // O app_id só chega depois da janela ser criada.
        win.connectObject('shown', () => {
            if (win === this._win)
                return;
            win.disconnectObject(this);
            this._adotar(win);
        }, this);
    }

    _adotar(win) {
        if (this._win || win.get_wm_class() !== APP_ID || win.get_transient_for())
            return;
        this._win = win;
        win.connectObject('unmanaged', () => {
            this._win = null;
            this._escondendo = null;
        }, this);
        win.hide_from_window_list();  // fora da dock e do Alt+Tab: o lugar dela é a bolinha
        win.stick();
        if (!win.minimized)
            this._posicionar();
    }

    _posicionar() {
        const [x, y, larg, alt] = this._settings.get_value('posicao').deepUnpack();
        const solta = this._solta() && x >= 0;
        this._lugar = solta ? this._lugarSolto(x, y, larg, alt) : this._aoLado(larg, alt);
        this._win.move_resize_frame(false, ...this._lugar);
    }

    _lugarSolto(x, y, larg, alt) {
        const a = this._area(x, y);
        const w = Math.min(larg, a.width - 2 * MARGEM);
        const h = Math.min(alt, a.height - 2 * MARGEM);
        return [
            Math.max(a.x, Math.min(x, a.x + a.width - w)),
            Math.max(a.y, Math.min(y, a.y + a.height - h)), w, h];
    }

    // Encosta a conversa na bolinha, do lado que tem mais espaço.
    _aoLado(larg, alt) {
        const b = this._ancora();
        const n = b.width;
        const [bx, by] = [Math.round(b.x), Math.round(b.y)];
        const a = this._area(bx + n / 2, by + n / 2);
        const [fimX, fimY] = [a.x + a.width, a.y + a.height];
        const livre = (antes, depois) => Math.max(antes, depois) - FOLGA - FOLGA;
        const ladoX = livre(bx - a.x, fimX - bx - n);
        const ladoY = livre(by - a.y, fimY - by - n);
        const esquerda = bx - a.x > fimX - bx - n;
        const acima = by - a.y > fimY - by - n;
        const prender = (v, min, max) => Math.max(min, Math.min(v, max));

        if (b.naBarra) {
            const w = Math.min(larg, a.width - 2 * FOLGA);
            const h = Math.min(alt, a.height - FOLGA_BARRA - FOLGA);
            return [prender(Math.round(bx + n / 2 - w / 2), a.x + FOLGA, fimX - FOLGA - w),
                a.y + FOLGA_BARRA, w, h];
        }

        if (ladoX >= larg || ladoX >= ladoY) {
            const w = Math.min(larg, ladoX);
            const h = Math.min(alt, a.height - 2 * FOLGA);
            return [
                esquerda ? bx - FOLGA - w : bx + n + FOLGA,
                prender(acima ? by + n - h : by, a.y + FOLGA, fimY - FOLGA - h), w, h];
        }
        // Tela estreita: abre em cima ou embaixo.
        const w = Math.min(larg, a.width - 2 * FOLGA);
        const h = Math.min(alt, ladoY);
        return [
            prender(esquerda ? bx + n - w : bx, a.x + FOLGA, fimX - FOLGA - w),
            acima ? by - FOLGA - h : by + n + FOLGA, w, h];
    }

    _guardar(win) {
        if (!win || win !== this._win || win.is_maximized() || win.is_fullscreen())
            return;
        const r = win.get_frame_rect();
        const solta = this._solta();
        const [, , w, h] = this._lugar;
        // Presa à bolinha, só o tamanho escolhido importa; ela volta para o lugar.
        if (solta || r.width !== w || r.height !== h) {
            this._settings.set_value('posicao', new GLib.Variant('(iiii)',
                solta ? [r.x, r.y, r.width, r.height] : [-1, -1, r.width, r.height]));
        }
        if (!solta)
            this._posicionar();
    }

    // Há outra janela na frente, tapando pelo menos um pedaço da conversa?
    _coberta() {
        const area = this._win.get_frame_rect();
        const janelas = global.display.sort_windows_by_stacking(
            global.workspace_manager.get_active_workspace().list_windows());
        return janelas.slice(janelas.indexOf(this._win) + 1).some(w =>
            !w.minimized && !w.skip_taskbar && w.get_frame_rect().overlap(area));
    }

    _alternar() {
        const win = this._win;
        if (win && this._escondendo === win)
            return;
        if (!win) {
            // Se o programa já está vivo, só mostra; senão, abre.
            this._pedir('Activate', new GLib.Variant('(a{sv})', [{}]), () => this._abrir());
        } else if (win.minimized) {
            this._posicionar();
            win.unminimize();
            win.activate(global.get_current_time());
        } else if (this._chama || this._coberta()) {
            // Vai direto para a conversa que está chamando.
            this._pedir('ActivateAction', new GLib.Variant('(sava{sv})', ['atender', [], {}]));
            win.activate(global.get_current_time());
        } else {
            this._esconder();
        }
    }

    // Clicou fora: espera soltar o botão e guarda a conversa. Soltar dentro dela é arrastar um arquivo.
    _clicouFora() {
        if (this._espera)
            return;
        this._espera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
            const [x, y, mods] = global.get_pointer();
            if (mods & BOTOES)
                return GLib.SOURCE_CONTINUE;
            this._espera = 0;
            const win = this._win;
            if (!win || win.minimized || this._escondendo === win)
                return GLib.SOURCE_REMOVE;
            const r = win.get_frame_rect();
            if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)
                win.activate(global.get_current_time());
            else
                this._esconder();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Os cliques em outras janelas não passam pelo palco do GNOME: o sinal é elas ganharem o foco.
    _mudouFoco() {
        const foco = global.display.focus_window;
        if (foco && global.get_pointer()[2] & BOTOES && this._ficaFora(foco.get_compositor_private()))
            this._clicouFora();
    }

    _ficaFora(alvo) {
        const win = this._win;
        // Com algo modal aberto (captura de tela, menus), o clique não é para sair da conversa.
        if (!win || win.minimized || this._escondendo === win || Main.modalCount > 0 ||
            !this._settings.get_boolean('esconder-ao-clicar-fora'))
            return false;
        for (const nosso of [this._bolinha, this._botao, Main.layoutManager.keyboardBox]) {
            if (alvo && nosso?.contains(alvo))
                return false;
        }
        while (alvo && !(alvo instanceof Meta.WindowActor))
            alvo = alvo.get_parent();
        const outra = alvo?.meta_window;
        // Os menus e diálogos da conversa e a janela de configurações fazem parte dela.
        return !outra || !(outra === win || win.is_ancestor_of_transient(outra) ||
            outra.get_wm_class() === 'org.gnome.Shell.Extensions');
    }

    _esconder() {
        const win = this._win;
        if (this._escondendo === win)
            return;
        const actor = win.get_compositor_private();
        actor.remove_all_transitions();
        this._encolher(actor);
        this._escondendo = win;
        actor.opacity = 0;
        this._pedir('ActivateAction', new GLib.Variant('(sava{sv})', ['esconder', [], {}]), () => {
            this._escondendo = null;
            actor.opacity = 255;
        });
    }
}
