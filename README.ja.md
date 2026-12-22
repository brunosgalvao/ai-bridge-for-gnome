# AI Bridge for GNOME

[English](README.md) · [Português](README.pt-BR.md) · [Español](README.es.md) · **日本語**

![考え中・許可待ち・回答完了のボール](previa.png)

GNOME のトップバーに置く小さなボールです。Claude Code などの端末用 AI を開き、今の状態を色で知らせます。

- 🔵 **青**: 考えています
- 🟡 **黄**: 許可を求めています
- 🟢 **緑**: 回答ができました

複数の会話を開くと、輪が会話ごとに分かれます。クリックすると、呼んでいる会話が開きます。会話を隠している間は、控えめな音で知らせます。

## AI

Claude Code、Google Antigravity、Codex、OpenCode は自分の状態を通知します。GitHub Copilot、Grok、Qwen、Kimi、Mistral Vibe、Goose、Crush、Amp など、端末で起動するほかの AI も使えます。その場合、状態は画面の動きから推測します(黄色はありません)。

各 AI のインストールとご自身のアカウントが必要です。AI Bridge は公式プログラムを端末で開くだけで、パスワードや会話は保存しません。貼り付けた画像は `~/.cache/widget-ia` に 7 日間残ります。

## 言語

システムの言語に従います: 英語、ポルトガル語、スペイン語、フランス語、ドイツ語、イタリア語、ロシア語、日本語、韓国語、簡体字中国語、ヒンディー語、アラビア語。それ以外の言語では英語で表示されます。翻訳には AI を利用しました。修正は [`po/`](po) へお寄せください。

## インストール

GNOME 51 向けに作られ、Fedora 45(Wayland)でのみテストしています。

> ⚠️ ほかの GNOME バージョンではテストしていませんが、動く可能性はあります。自己責任で試す場合は、インストール前に `extensao/metadata.json` の `shell-version` に自分のバージョンを追加してください(例: `["50", "51"]`)。

```bash
sudo dnf install python3-gobject gtk4 libadwaita vte291-gtk4 pipewire-utils gettext
git clone https://github.com/brunosgalvao/ai-bridge-for-gnome.git
cd ai-bridge-for-gnome
./instalar.sh
```

一度ログアウトし、ログインし直してから実行してください:

```bash
gnome-extensions enable widget-ia@local
```

ボールを**クリック**するか **Super+C** で会話を開きます。**右クリック**で設定を開けます。**–** で隠しても会話は続き、**X** で終了します。

## アンインストール

```bash
gnome-extensions disable widget-ia@local
rm -r ~/.local/share/gnome-shell/extensions/widget-ia@local
rm ~/.local/share/applications/local.WidgetIA.desktop
```

## ライセンス

[GPL-3.0-or-later](LICENSE)。AI のシンボルは [lobe-icons](https://github.com/lobehub/lobe-icons)(MIT)のものです。商標は各社に帰属し、本プロジェクトは各社と関係ありません。
