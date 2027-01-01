# ha-swipe-kiosk

[English](README.md) | 日本語 | [简体中文](README.zh-CN.md)

Home Assistant のダッシュボードを、タブレットで使いやすくするプラグインです。

- **スワイプ**: 指に追従する横スワイプで、ダッシュボードのタブを切り替えます。スマホでも動きます。
- **全画面**: 左メニューとヘッダーを隠します。初期設定では、Android タブレットで開いたときだけです。今のタブ名は左上（バッジと同じ行）に出ます。

![通常の表示と、全画面の表示](docs/overview.svg)

*左: 通常の表示。右: 全画面の表示。タブ名だけが残り、横スワイプでタブが替わる。*

必要なもの: Home Assistant 2026.1 以降

## 入れ方

### Marketplace から入れる（HA 2026.11 以降）

[![自分の HA の Marketplace で開く](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=thundermiracle&repository=ha-swipe-kiosk&category=plugin)

1. 上のボタンを押すか、設定 → Marketplace → 右上の「リンクから追加」に `https://github.com/thundermiracle/ha-swipe-kiosk` を入れて追加します。
   初めてのときは、GitHub への接続を求められます。
2. 追加された Swipe Kiosk を開いてインストールし、ブラウザーを再読み込みします。ファイルの配置とリソースの登録は自動です。
3. [ダッシュボードで有効にします](#ダッシュボードで有効にする)。

HA 2026.10 以前では、手順 1 の代わりに、HACS の ⋮ → Custom repositories から、種類「Dashboard」で追加します。

### 手で入れる

1. [最新の Release](https://github.com/thundermiracle/ha-swipe-kiosk/releases/latest) の `swipe-kiosk.js` を、HA の `/config/www/swipe-kiosk/` に置きます。
   `www` フォルダを新しく作ったときは、HA を一度再起動します。
2. 設定 → ダッシュボード → 右上の ⋮ → リソース → リソースを追加（種類は「JavaScript モジュール」）

   ```
   /local/swipe-kiosk/swipe-kiosk.js?v=1
   ```
3. [ダッシュボードで有効にします](#ダッシュボードで有効にする)。

あとから Marketplace に切り替えるときは、手で登録したリソースを先に消します。

## ダッシュボードで有効にする

1. 使いたいダッシュボードで、編集（鉛筆）→ ⋮ → 詳細設定エディタを開き、一番上に1行足して保存します。

   ```yaml
   swipe_kiosk: true
   ```
2. タブレットやスマホで HA を開き直します。

## 使い方（全画面のとき）

左上のタブ名を押すと、タブの一覧が開きます。

- 一覧からタブを選んで移動できます。
- 「メニューとヘッダーを表示」で、編集や設定のための通常の表示に戻ります。右下の「全画面に戻す」を押すか、HA を開き直すと、全画面に戻ります。

編集中、サブビュー、`swipe_kiosk` を書いていない画面では、メニューとヘッダーは隠れません。

## 設定

省略したものは初期値になります。

```yaml
swipe_kiosk:
  swipe: true
  kiosk: android_tablet
```

| 項目 | 値 | 内容 |
|---|---|---|
| `swipe` | `true`（初期値）/ `false` | スワイプでタブを切り替える |
| `kiosk` | `android_tablet`（初期値） | Android タブレットだけ全画面 |
| | `tablet` | Android タブレットと iPad |
| | `all` | すべての端末 |
| | `false` | 全画面を使わない |
| `debug` | `true` / `false`（初期値） | 画面の下に、スワイプの fps を出す |

### 1台だけ変える

その端末のブラウザーで、URL の末尾に次のどれかを付けて一度開きます。そのブラウザーに保存されます。

- `?kiosk=on`: `kiosk: false` のダッシュボードを除いて、必ず全画面（タブレットと判定されないとき、PC で見た目を確かめたいとき）
- `?kiosk=off`: 全画面にしない
- `?kiosk=auto`: 元に戻す（ダッシュボードの `kiosk` の設定に従う）

### 言語

ボタンの文言は、HA のプロファイルで選んだ言語に合わせて、英語・日本語・簡体字中国語・繁体字中国語になります。ほかの言語では英語になります。

## 更新

- **Marketplace から入れた場合**: 新しい Release が出ると、設定の一番上に出ます（HA が確認するのは 48 時間おきと、起動したとき）。
- **手で入れた場合**: `swipe-kiosk.js` を差し替え、リソースの URL の `?v=` の数字を変えます。変えないと、端末に残った古いファイルが使われ続けます。

## 知っておくこと

- HA の公開されていない作りを使うため、HA の更新で動かなくなることがあります。そのときは、できるだけ、スワイプはアニメーションなしの切り替えに、全画面は通常の表示に戻るようにしてあります。
- Android 自体の上下のバーや、ブラウザーのアドレス欄は隠しません。
- 開いた直後は、プラグインが読み込まれるまで一瞬ヘッダーが見えます。

## 開発

`dist/swipe-kiosk.js` を直接編集します。ビルドも、追加で入れるものもありません。

```bash
cp .githooks/pre-push .git/hooks/      # clone したあとに一度だけ。push の前に検査が走る
python3 test/run.py                    # プラグインのテスト（Chrome か Brave を使う）
python3 -m unittest discover -s test   # スクリプトのテスト
```

自宅や個人の情報は入れません。例・テスト・図には、実際のダッシュボードの画面やタブ名を写さず、作った名前を使います。IP アドレス、位置、メールアドレス、鍵、画像などが混ざったコミットは、push の前に止めます（CI でも調べますが、push のあとなので知らせるだけです）。人や部屋の名前は見分けられないので、自分でも読み返します。

main に push すると、CI がテストのあとに番号を決め、`swipe-kiosk.js` を付けた Release を作ります。番号はコミットの書き出しで決まるので、手では変えません。

| コミット | 番号 |
|---|---|
| `fix: …` / `perf: …` | 1.0.0 → 1.0.1 |
| `feat: …` | 1.0.0 → 1.1.0 |
| `feat!: …` / 本文に `BREAKING CHANGE: …` | 1.0.0 → 2.0.0 |
| `docs:` / `test:` / `ci:` など | Release を作らない |

`feat`・`fix`・`perf` の題名は、更新内容として HA にそのまま出るので、英語で書きます。

他の人の PR は、手元で動かさずに CI で確かめます。コミットの文（squash で取り込むなら題名も）が Release の番号と更新内容になるので、読んでから取り込みます。

画面の文言は、`dist/swipe-kiosk.js` の先頭近くの `TEXT` にあります。README を直したら、ほかの言語の README も直します。

## ライセンス

[MIT](LICENSE)
