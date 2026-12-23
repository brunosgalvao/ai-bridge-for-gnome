import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';
import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

// Traduzidos em _lista.
const SONS = [['nenhum', 'None'], ['simples', 'Simple'], ['duplo', 'Simple, two notes'], ['acorde', 'Chord'], ['sino', 'Bell'], ['gota', 'Drop'], ['chamado', 'Call']];
const MODELOS = [['', 'Claude Code default'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];

// As mesmas pastas que o widget.py procura.
function achar(programa) {
    if (programa.startsWith('~/'))
        programa = GLib.get_home_dir() + programa.slice(1);
    const casa = Gio.File.new_for_path(GLib.get_home_dir());
    const pastas = [];
    for (const info of casa.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null)) {
        if (info.get_name().startsWith('.'))
            pastas.push(`${casa.get_path()}/${info.get_name()}/bin/${programa}`);
    }
    const local = `${casa.get_path()}/.local/bin/${programa}`;
    const existe = c => GLib.file_test(c, GLib.FileTest.IS_EXECUTABLE);
    const caminho = existe(local) ? local
        : GLib.find_program_in_path(programa) ?? pastas.sort().find(existe) ?? null;
    // O VS Code deixa um "copilot" que só oferece instalar o verdadeiro.
    if (caminho && GLib.file_test(caminho, GLib.FileTest.IS_SYMLINK) &&
        GLib.file_read_link(caminho).includes('copilot-shim'))
        return null;
    return caminho;
}

function programaDe(comando) {
    try {
        return GLib.shell_parse_argv(comando)[1][0];
    } catch {
        return null;
    }
}

export default class Preferencias extends ExtensionPreferences {
    fillPreferencesWindow(janela) {
        this.initTranslations('widget-ia');
        const s = this.getSettings();
        janela._ajustes = s;
        janela.set_default_size(640, 720);
        janela.add(this._aparencia(s));
        janela.add(this._conexao(s, janela));
        janela.add(this._uso(s, janela));
    }

    _pagina(titulo, icone) {
        return new Adw.PreferencesPage({title: titulo, icon_name: icone});
    }

    _lista(s, chave, titulo, subtitulo, opcoes) {
        const linha = new Adw.ComboRow({
            title: titulo, subtitle: subtitulo,
            model: Gtk.StringList.new(opcoes.map(o => _(o[1]))),
            selected: Math.max(0, opcoes.findIndex(o => o[0] === s.get_string(chave))),
        });
        linha.connect('notify::selected', () => s.set_string(chave, opcoes[linha.selected][0]));
        return linha;
    }

    _numero(s, chave, titulo, lower, upper, step_increment) {
        const linha = new Adw.SpinRow({
            title: titulo, adjustment: new Gtk.Adjustment({lower, upper, step_increment}),
        });
        s.bind(chave, linha, 'value', Gio.SettingsBindFlags.DEFAULT);
        return linha;
    }

    _chave(s, chave, title, subtitle = '') {
        const linha = new Adw.SwitchRow({title, subtitle});
        s.bind(chave, linha, 'active', Gio.SettingsBindFlags.DEFAULT);
        return linha;
    }

    _deslizante(s, chave, title, [lower, upper, passo], [pouco, muito]) {
        const linha = new Adw.ActionRow({title});
        const barra = new Gtk.Scale({
            adjustment: new Gtk.Adjustment({lower, upper, step_increment: passo, page_increment: passo}),
            digits: 0, round_digits: 0, width_request: 260, margin_end: 14, valign: Gtk.Align.CENTER,
        });
        barra.add_mark(lower, Gtk.PositionType.BOTTOM, pouco);
        barra.add_mark(upper, Gtk.PositionType.BOTTOM, muito);
        // Sem isto, rolar a página com o mouse em cima mudaria o valor.
        const controles = barra.observe_controllers();
        for (let i = controles.get_n_items() - 1; i >= 0; i--) {
            const c = controles.get_item(i);
            if (c instanceof Gtk.EventControllerScroll)
                barra.remove_controller(c);
        }
        s.bind(chave, barra.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        linha.add_suffix(barra);
        return linha;
    }

    _aparencia(s) {
        const pagina = this._pagina(_('Appearance'), 'applications-graphics-symbolic');
        const grupo = new Adw.PreferencesGroup({description: _('Changes show up right away.')});
        const [, dados] = this.dir.get_child('temas.json').load_contents(null);
        const temas = JSON.parse(new TextDecoder().decode(dados));
        grupo.add(this._lista(s, 'tema', _('Theme'), '', temas.map(t => [t.id, t.nome])));
        grupo.add(this._chave(s, 'bolinha-escura', _('Dark ball'), _('When off, the center is light')));
        grupo.add(this._chave(s, 'simbolo-da-ia', _('AI symbol in the middle'),
            _('Shown while it thinks or when the answer is ready')));
        grupo.add(this._numero(s, 'tamanho-bolinha', _('Size on the desktop'), 24, 120, 4));
        grupo.add(this._numero(s, 'tamanho-barra', _('Size in the top bar'), 16, 26, 2));
        grupo.add(this._numero(s, 'opacidade', _('Background opacity (%)'), 30, 100, 5));
        grupo.add(this._numero(s, 'cantos', _('Rounded corners'), 0, 40, 2));

        const linha = new Adw.ActionRow({title: _('Font')});
        const fonte = new Gtk.FontDialogButton({
            dialog: new Gtk.FontDialog(), valign: Gtk.Align.CENTER,
            font_desc: Pango.FontDescription.from_string(s.get_string('fonte')),
        });
        fonte.connect('notify::font-desc', () => s.set_string('fonte', fonte.font_desc.to_string()));
        linha.add_suffix(fonte);
        grupo.add(linha);
        pagina.add(grupo);
        return pagina;
    }

    _conexao(s, janela) {
        const pagina = this._pagina(_('Connection'), 'network-server-symbolic');
        const [, dados] = this.dir.get_child('ias.json').load_contents(null);
        const catalogo = JSON.parse(new TextDecoder().decode(dados));
        const extras = () => s.get_value('ias-extras').deepUnpack();

        const contas = new Adw.PreferencesGroup({
            title: _('AIs on this computer'),
            description: _('They appear under the + button of the conversation. To sign in, open the AI there.'),
        });
        const botao = new Gtk.Button({
            icon_name: 'view-refresh-symbolic', css_classes: ['flat'],
            tooltip_text: _('Check again'), valign: Gtk.Align.CENTER,
        });
        contas.set_header_suffix(botao);
        pagina.add(contas);

        const nova = new Adw.PreferencesGroup({
            title: _('Add another AI'),
            description: _('Works with any AI that opens in a terminal. The command is what you would type there.'),
        });
        const nome = new Adw.EntryRow({title: _('Name')});
        const comando = new Adw.EntryRow({title: _('Command')});
        const adicionar = new Adw.ButtonRow({title: _('Add'), sensitive: false});
        nova.add(nome);
        nova.add(comando);
        nova.add(adicionar);
        pagina.add(nova);
        const conferir = () => (adicionar.sensitive =
            !!nome.text.trim() && !!programaDe(comando.text.trim() || "'"));
        nome.connect('changed', conferir);
        comando.connect('changed', conferir);
        adicionar.connect('activated', () => {
            const n = nome.text.trim();
            s.set_value('ias-extras', new GLib.Variant('a(ss)',
                [...extras().filter(e => e[0] !== n), [n, comando.text.trim()]]));
            nome.text = comando.text = '';
        });

        const principal = new Adw.ComboRow({title: _('Main AI')});
        let opcoes = [], montando = false;
        principal.connect('notify::selected', () => {
            if (!montando && opcoes[principal.selected])
                s.set_string('ia-inicial', opcoes[principal.selected][0]);
        });

        let linhas = [];
        const montar = () => {
            linhas.forEach(l => contas.remove(l));
            linhas = [];
            opcoes = [];
            const faltam = [];
            const por = l => {
                contas.add(l);
                linhas.push(l);
            };
            for (const ia of catalogo) {
                if (!achar(ia.comando[0])) {
                    faltam.push(ia);
                    continue;
                }
                const l = new Adw.ActionRow({title: ia.nome});
                this._verificar(l, ia);
                por(l);
                opcoes.push([ia.id, ia.nome]);
            }
            for (const [n, c] of extras()) {
                const programa = programaDe(c);
                const existe = programa && achar(programa);
                const l = new Adw.ActionRow({
                    title: n, subtitle: existe ? c : _('Command not found: %s').replace('%s', () => c), use_markup: false,
                });
                const tirar = new Gtk.Button({
                    icon_name: 'user-trash-symbolic', css_classes: ['flat'],
                    tooltip_text: _('Remove from the list'), valign: Gtk.Align.CENTER,
                });
                tirar.connect('clicked', () => s.set_value('ias-extras',
                    new GLib.Variant('a(ss)', extras().filter(e => e[0] !== n))));
                l.add_suffix(tirar);
                por(l);
                if (existe)
                    opcoes.push([`extra:${n}`, n]);
            }
            opcoes.push(['terminal', 'Terminal']);
            if (faltam.length) {
                const mais = new Adw.ExpanderRow({
                    title: _('Others you can install'),
                    subtitle: _('Once installed, they appear here on their own'),
                });
                for (const ia of faltam) {
                    const l = new Adw.ActionRow({title: ia.nome, activatable: true});
                    l.add_suffix(new Gtk.Label({label: _('How to install'), css_classes: ['dim-label']}));
                    l.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
                    l.connect('activated', () => new Gtk.UriLauncher({uri: ia.site}).launch(janela, null, null));
                    mais.add_row(l);
                }
                por(mais);
            }
            montando = true;
            principal.model = Gtk.StringList.new(opcoes.map(o => o[1]));
            principal.selected = Math.max(0, opcoes.findIndex(o => o[0] === s.get_string('ia-inicial')));
            montando = false;
        };
        montar();
        botao.connect('clicked', montar);
        s.connect('changed::ias-extras', montar);

        const abrir = new Adw.PreferencesGroup({
            title: _('When opening'), description: _('Applies to the next tabs.'),
        });
        abrir.add(principal);
        abrir.add(this._lista(s, 'modelo-claude', _('Claude model'), '', MODELOS));
        abrir.add(this._chave(s, 'continuar-conversa', _('Continue the last Claude conversation'),
            _('Resumes the most recent conversation in the folder, even one from another terminal')));

        const pasta = new Adw.ActionRow({title: _('Working folder'), activatable: true});
        const mostrar = () => (pasta.subtitle = GLib.markup_escape_text(
            s.get_string('pasta') || _('Home folder'), -1));
        mostrar();
        s.connect('changed::pasta', mostrar);
        pasta.add_suffix(new Gtk.Image({icon_name: 'folder-open-symbolic'}));
        pasta.connect('activated', () => {
            new Gtk.FileDialog({title: _('Working folder')}).select_folder(janela, null, (d, res) => {
                try {
                    s.set_string('pasta', d.select_folder_finish(res).get_path() ?? '');
                } catch {
                    // Escolha cancelada.
                }
            });
        });
        abrir.add(pasta);
        pagina.add(abrir);
        return pagina;
    }

    _verificar(linha, {comando, conta}) {
        if (!conta) {
            linha.subtitle = _('Installed');
            return;
        }
        linha.subtitle = _('Checking…');
        const proc = Gio.Subprocess.new([achar(comando[0]), ...conta],
            Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
        proc.wait_async(null, () => {
            linha.subtitle = proc.get_successful()
                ? _('Account connected') : _('Installed, no account connected');
        });
    }

    _uso(s, janela) {
        const pagina = this._pagina(_('Behavior'), 'preferences-system-symbolic');
        // Estas opções não valem quando tudo fica só na barra.
        const some = linha => {
            s.bind('so-na-barra', linha, 'sensitive',
                Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.INVERT_BOOLEAN);
            return linha;
        };
        const barra = new Adw.PreferencesGroup({title: _('Top bar')});
        barra.add(this._chave(s, 'so-na-barra', _('Use only the top bar'),
            _('The ball never appears on the desktop and the conversation opens attached to the bar')));
        barra.add(some(this._chave(s, 'icone-na-barra', _('Ball in the top bar'),
            _('When off, the one on the desktop is always shown'))));
        barra.add(some(this._lista(s, 'clique-na-barra', _('When you click it'), '', [
            ['bolinha', _('Show or put away the ball')], ['conversa', _('Open the conversation')]])));
        pagina.add(barra);

        const ritmo = new Adw.PreferencesGroup({title: _('Conversation speed')});
        ritmo.add(this._deslizante(s, 'velocidade-abrir', _('When opening'), [1, 10, 1], [_('Slow'), _('Instant')]));
        ritmo.add(this._deslizante(s, 'velocidade-esconder', _('When hiding'), [1, 10, 1], [_('Slow'), _('Instant')]));
        pagina.add(ritmo);

        const sons = new Adw.PreferencesGroup({
            title: _('Sounds'), description: _('When you change the volume or the sound, it plays for you to hear.'),
        });
        sons.add(this._chave(s, 'sons', _('Play sounds')));
        const tocar = chave => {
            const som = this.dir.get_child('sons').get_child(`${s.get_string(chave)}.wav`);
            if (som.query_exists(null))
                Gio.Subprocess.new(['pw-play', '--media-role=AIBridge', `--volume=${s.get_int('som-volume') / 100}`, som.get_path()],
                    Gio.SubprocessFlags.STDERR_SILENCE);
        };
        // Toca uma vez só, quando a pessoa para de arrastar.
        let espera = 0;
        s.connect('changed::som-volume', () => {
            if (espera)
                GLib.source_remove(espera);
            espera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
                espera = 0;
                tocar('som-pronto');
                return GLib.SOURCE_REMOVE;
            });
        });
        s.connect('changed::som-pronto', () => tocar('som-pronto'));
        s.connect('changed::som-esperando', () => tocar('som-esperando'));
        for (const linha of [
            this._deslizante(s, 'som-volume', _('Volume'), [5, 100, 5], [_('Low'), _('High')]),
            this._lista(s, 'som-pronto', _('When the answer arrives'), '', SONS),
            this._lista(s, 'som-esperando', _('When the AI asks for permission'), '', SONS),
            this._chave(s, 'som-so-fechada', _('Only while the conversation is hidden'), _('When off, it also plays while it is open')),
        ]) {
            s.bind('sons', linha, 'sensitive', Gio.SettingsBindFlags.GET);
            sons.add(linha);
        }
        pagina.add(sons);

        const grupo = new Adw.PreferencesGroup({title: _('Desktop and conversation')});
        grupo.add(some(this._chave(s, 'bolinha-no-inicio', _('Start with the ball on the desktop'),
            _('When off, only the one in the bar appears at login'))));
        grupo.add(some(this._chave(s, 'bolinha-sempre-visivel', _('Ball always on top'),
            _('When off, it stays on the desktop, behind the windows'))));
        grupo.add(this._chave(s, 'esconder-ao-clicar-fora', _('Hide when you click outside'),
            _('When off, it only hides with the ball, the – button or the shortcut')));
        grupo.add(some(this._chave(s, 'conversa-solta', _('Detached conversation'),
            _('When off, it always opens next to the ball and follows it'))));
        grupo.add(this._chave(s, 'abrir-com-sistema', _('Open the conversation at login'),
            _('When off, it opens on the first click on the ball')));

        const linha = new Adw.ActionRow({
            title: _('Shortcut'), subtitle: _('Opens or hides the conversation'), activatable: true,
        });
        const rotulo = new Gtk.ShortcutLabel({valign: Gtk.Align.CENTER});
        const mostrar = () => (rotulo.accelerator = s.get_strv('atalho')[0] ?? '');
        mostrar();
        s.connect('changed::atalho', mostrar);
        linha.add_suffix(rotulo);
        linha.connect('activated', () => this._capturar(s, janela));
        grupo.add(linha);

        const voltar = new Adw.ButtonRow({title: _('Move the ball back to the corner of the screen')});
        voltar.connect('activated', () => {
            s.reset('posicao-bolinha');
            s.reset('posicao');
        });
        grupo.add(voltar);
        pagina.add(grupo);
        return pagina;
    }

    _capturar(s, janela) {
        const dialogo = new Adw.AlertDialog({
            heading: _('New shortcut'), body: _('Press the keys, for example Super+C. Esc cancels.'),
        });
        const teclas = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        const superficie = janela.get_surface();
        superficie.inhibit_system_shortcuts(null);
        dialogo.connect('closed', () => superficie.restore_system_shortcuts());
        teclas.connect('key-pressed', (_c, tecla, _cod, estado) => {
            const mods = estado & Gtk.accelerator_get_default_mod_mask();
            if (tecla === Gdk.KEY_Escape && !mods) {
                dialogo.close();
            } else if (mods & ~Gdk.ModifierType.SHIFT_MASK && Gtk.accelerator_valid(tecla, mods)) {
                s.set_strv('atalho', [Gtk.accelerator_name(Gdk.keyval_to_lower(tecla), mods)]);
                dialogo.close();
            }
            return Gdk.EVENT_STOP;
        });
        dialogo.add_controller(teclas);
        dialogo.present(janela);
    }
}
