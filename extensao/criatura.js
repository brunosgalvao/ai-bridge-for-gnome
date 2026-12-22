// A bolinha: clara ou escura, translúcida, de tamanho fixo. O contorno é uma luz que muda de cor conforme o estado.
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

const QUADRO_MS = 33;
const AZUL = [0.13, 0.42, 1.0];
const AZUL_CLARO = [0.35, 0.75, 1.0];
const AMARELO = [1.0, 0.70, 0.16];
const VERDE = [0.22, 0.80, 0.46];

// [distância do centro, opacidade, quanto da luz do contorno reflete].
// As camadas se fundem: densas na borda, quase transparentes no centro.
const CLARA = [[0, 0.42, 0.04], [0.35, 0.5, 0.08], [0.6, 0.68, 0.16], [0.82, 0.86, 0.32], [1, 0.95, 0.6]];
const ESCURA = [[0, 0.3, 0.03], [0.35, 0.42, 0.06], [0.6, 0.58, 0.13], [0.82, 0.74, 0.26], [1, 0.88, 0.5]];

const misturar = (a, b, k) => a + (b - a) * k;

const TROCA_MS = 1800;   // quanto tempo cada símbolo fica no meio
const VAO = 0.13;        // espaço entre as fatias, em radianos
const TOPO = -Math.PI / 2;

export const Criatura = GObject.registerClass(
class Criatura extends St.Widget {
    // miudo: na barra há pouco espaço, então menos brilho e mais bolinha.
    _init(miudo = false) {
        super._init({
            reactive: true, track_hover: true, accessible_name: 'AI Bridge for GNOME',
            layout_manager: new Clutter.BinLayout(),
        });
        this.set_pivot_point(0.5, 0.5);
        this._descanso = [0.85, 0.86, 0.9];
        this._fatias = [this._novaFatia(null)];
        this._raio = miudo ? 0.84 : 0.62;
        this._traco = miudo ? 0.13 : 0.09;
        this._tamanhoSimbolo = miudo ? 0.46 : 0.3;
        this._escura = false;
        this._pasta = null;    // onde estão os símbolos
        this._mostrada = null; // id da conversa cujo símbolo está no meio
        this._t = 0;
        this._relogio = 0;
        this._troca = 0;
        this._simbolo = new St.Icon({
            x_expand: true, y_expand: true, opacity: 0,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
        });
        this._letra = new St.Label({
            x_expand: true, y_expand: true, opacity: 0,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
        });
        this._tela = new St.DrawingArea({x_expand: true, y_expand: true});
        this.add_child(this._tela);
        this.add_child(this._simbolo);
        this.add_child(this._letra);
        this._tela.connect('repaint', () => this._desenhar());
        this.connect('notify::width', () => this._mostrar());
        this.connect('destroy', () => this._parar());
    }

    // luz: força do brilho, fraca no descanso e 1 acesa.
    _novaFatia(conversa) {
        return {id: null, ia: null, estado: 'repouso', ...conversa, cor: [...this._descanso], luz: 0.35};
    }

    set corDescanso(hex) {
        this._descanso = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
        this._andar();
    }

    set escura(sim) {
        this._escura = sim;
        this._mostrar();
        this._tela.queue_repaint();
    }

    set simbolos(pasta) {
        this._pasta = pasta;
        this._mostrar();
    }

    // Uma fatia do contorno por conversa aberta: [{id, ia, estado}].
    set conversas(lista) {
        const antes = new Map(this._fatias.map(f => [f.id, f]));
        // Quem acabou de pedir permissão passa na frente no meio da bolinha.
        const pediu = lista.find(c => c.estado === 'esperando' && antes.get(c.id)?.estado !== 'esperando');
        if (pediu)
            this._mostrada = pediu.id;
        this._fatias = (lista.length ? lista : [{id: null, estado: 'repouso'}]).map(c =>
            antes.has(c.id) ? Object.assign(antes.get(c.id), c) : this._novaFatia(c));
        this._rodizio();
        this._andar();
    }

    get estados() {
        return this._fatias.map(f => f.estado);
    }

    _parar() {
        for (const nome of ['_relogio', '_troca']) {
            if (this[nome])
                GLib.source_remove(this[nome]);
            this[nome] = 0;
        }
    }

    // ---- símbolo do meio ----

    // Com várias IAs ativas, os símbolos se revezam.
    _rodizio() {
        const ativas = this._fatias.filter(f => f.estado !== 'repouso');
        if (!ativas.some(f => f.id === this._mostrada))
            this._mostrada = ativas[0]?.id ?? null;
        this._mostrar();
        if (ativas.length > 1 && !this._troca) {
            this._troca = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TROCA_MS, () => {
                const agora = this._fatias.filter(f => f.estado !== 'repouso');
                if (agora.length < 2) {
                    this._troca = 0;
                    return GLib.SOURCE_REMOVE;
                }
                const i = agora.findIndex(f => f.id === this._mostrada);
                this._mostrada = agora[(i + 1) % agora.length].id;
                this._mostrar();
                this._tela.queue_repaint();
                return GLib.SOURCE_CONTINUE;
            });
        }
    }

    _mostrar() {
        const f = this._fatias.find(x => x.id !== null && x.id === this._mostrada);
        const visivel = f && this._pasta;
        let arquivo = null;
        if (visivel) {
            const n = Math.round(this.width * this._tamanhoSimbolo);
            arquivo = Gio.File.new_for_path(`${this._pasta}/${f.ia}-symbolic.svg`);
            const [claro, forte] = {
                pronto: ['#6be39c', '#0c7a3d'], esperando: ['#ffd27a', '#8f5200'],
            }[f.estado] ?? ['#8fc1ff', '#1450c8'];
            const tom = this._escura ? claro : forte;
            if (arquivo.query_exists(null)) {
                this._simbolo.set({gicon: new Gio.FileIcon({file: arquivo}), icon_size: n});
                this._simbolo.style = `color: ${tom};`;
            } else {
                // IA adicionada pela pessoa: a primeira letra do nome.
                arquivo = null;
                this._letra.text = [...f.ia.replace(/^extra:/, '')][0]?.toUpperCase() ?? '';
                this._letra.style = `color: ${tom}; font-weight: bold; font-size: ${n}px;`;
            }
        }
        for (const [ator, sim] of [[this._simbolo, visivel && arquivo], [this._letra, visivel && !arquivo]])
            ator.ease({opacity: sim ? 255 : 0, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    // ---- luz do contorno ----

    _andar() {
        if (!this._relogio) {
            this._relogio = GLib.timeout_add(GLib.PRIORITY_DEFAULT, QUADRO_MS, () => {
                if (this._quadro())
                    return GLib.SOURCE_CONTINUE;
                this._relogio = 0;
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _quadro() {
        // Pensando, o contorno passeia entre dois azuis.
        const onda = 0.5 + 0.5 * Math.sin(this._t * 2.4);
        this._t += QUADRO_MS / 1000;
        let mexendo = false;
        for (const f of this._fatias) {
            const pensando = f.estado === 'pensando';
            const alvo = pensando ? AZUL.map((c, i) => misturar(c, AZUL_CLARO[i], onda))
                : ({pronto: VERDE, esperando: AMARELO})[f.estado] ?? this._descanso;
            const luz = f.estado === 'repouso' ? 0.35 : 1;
            f.luz = misturar(f.luz, luz, 0.12);
            f.cor = f.cor.map((c, i) => misturar(c, alvo[i], 0.12));
            const anda = pensando || Math.abs(f.luz - luz) > 0.005 ||
                f.cor.some((c, i) => Math.abs(c - alvo[i]) > 0.004);
            if (!anda)
                f.cor = [...alvo];
            mexendo ||= anda;
        }
        if (this.mapped)
            this._tela.queue_repaint();
        // Parada não gasta nada: o relógio só anda quando há movimento.
        return mexendo;
    }

    _desenhar() {
        const cr = this._tela.get_context();
        const [w, h] = this._tela.get_surface_size();
        const m = Math.min(w, h) / 2;
        const raio = m * this._raio;
        const n = this._fatias.length;
        const passo = 2 * Math.PI / n;
        cr.translate(w / 2, h / 2);

        // Luz que se espalha para fora do contorno, cada fatia com a sua cor.
        cr.setAntialias(n > 1 ? Cairo.Antialias.NONE : Cairo.Antialias.DEFAULT);
        const partes = n > 1 ? 12 : 1;
        this._fatias.forEach((f, i) => {
            for (let p = 0; p < partes; p++) {
                // Perto da divisa, a cor se mistura com a da vizinha.
                const onde = (p + 0.5) / partes;
                const vizinha = this._fatias[(i + (onde < 0.5 ? n - 1 : 1)) % n];
                const k = Math.max(0, Math.abs(onde - 0.5) - 0.3) * 2.5;
                const [r, g, b] = f.cor.map((c, j) => misturar(c, vizinha.cor[j], k));
                const luz = misturar(f.luz, vizinha.luz, k);
                const halo = new Cairo.RadialGradient(0, 0, raio * 0.95, 0, 0, m);
                for (const [lugar, forca] of [[0, 0.85], [0.2, 0.5], [0.45, 0.22], [0.7, 0.07], [1, 0]])
                    halo.addColorStopRGBA(lugar, r, g, b, forca * luz);
                cr.setSource(halo);
                const a = TOPO + passo * (i + p / partes), z = a + passo / partes;
                cr.newPath();
                cr.arc(0, 0, m, a, z);
                cr.arcNegative(0, 0, raio, z, a);
                cr.closePath();
                cr.fill();
            }
        });
        cr.setAntialias(Cairo.Antialias.DEFAULT);

        const media = [0, 1, 2].map(j => this._fatias.reduce((t, f) => t + f.cor[j], 0) / n);
        const luz = this._fatias.reduce((t, f) => t + f.luz, 0) / n;
        const base = this._escura ? [0.04, 0.05, 0.07] : [1, 1, 1];
        const miolo = new Cairo.RadialGradient(0, 0, 0, 0, 0, raio);
        for (const [onde, opacidade, reflexo] of this._escura ? ESCURA : CLARA) {
            const cor = base.map((c, j) => misturar(c, media[j], reflexo * luz));
            miolo.addColorStopRGBA(onde, ...cor, opacidade);
        }
        cr.setSource(miolo);
        cr.newPath();
        cr.arc(0, 0, raio, 0, 2 * Math.PI);
        cr.fill();

        // O contorno. A fatia da IA que está no meio fica mais grossa.
        const vao = n > 1 ? VAO : 0;
        this._fatias.forEach((f, i) => {
            cr.setLineWidth(m * this._traco * (n > 1 && f.id === this._mostrada ? 1.8 : 1));
            cr.setSourceRGBA(...f.cor, 1);
            cr.newPath();
            cr.arc(0, 0, raio, TOPO + passo * i + vao / 2, TOPO + passo * (i + 1) - vao / 2);
            cr.stroke();
        });
        cr.$dispose();
    }
});
