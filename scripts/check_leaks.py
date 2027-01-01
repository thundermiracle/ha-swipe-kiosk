#!/usr/bin/env python3
"""公開してはいけないもの（自宅や個人の情報、鍵）が、コミットに混ざっていないかを調べる。

  python3 scripts/check_leaks.py [コミット]   省略すると、今いるコミットまで

あとのコミットで消しても履歴からは読めるので、全コミットのメッセージと、足された行を見る。
見つけた値そのものは出さない（公開リポジトリの CI の記録は、誰でも読めるため）。
"""
import re
import subprocess
import sys

RULES = {
    # 自分自身（127.*）、説明用の番地、ブラウザーの名乗り（Chrome/140.0.0.0）は除く
    'IP アドレス': r'\b(?!127\.|0\.0\.0\.0\b|\d+\.0\.0\.0\b|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)(?:\d{1,3}\.){3}\d{1,3}\b',
    'IPv6 アドレス': r'(?i)\b(?:[23][0-9a-f]{3}|f[cd][0-9a-f]{2}|fe80)(?::[0-9a-f]{0,4}){3,7}\b',
    'MAC アドレス': r'\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b',
    '家の中の機器の名前': r'\b(?!homeassistant\.)[\w-]+\.(?:local|lan|internal|home\.arpa)\b(?!\.\w)|https?://(?!localhost\b|homeassistant\b)[\w-]+[:/]',
    '外から家の HA に入る URL': r'\b[\w-]+\.(?:ui\.nabu\.casa|duckdns\.org|ts\.net|mydns\.jp|synology\.me)\b|\bhooks\.nabu\.casa/',
    '緯度・経度': r'(?i)(?:\blat|\blng|\blon|latitude|longitude|緯度|経度)\W{0,4}-?\d+\.\d|\b\d{1,3}\.\d{4,},\s*-?\d{1,3}\.\d{4,}\b',
    '郵便番号・住所': r'〒\s*\d{3}-?\d{4}|(?:東京都|北海道|京都府|大阪府|\w{2,3}県)\w{1,8}?[市区町村郡]',
    '電話番号': r'\b0\d{1,3}-\d{2,4}-\d{4}\b|\b0[5789]0\d{8}\b|\+81[\d-]{9,}',
    'メールアドレス': r'\b(?!(?:git|noreply)@github\.com\b)[\w.+-]+@(?!(?:[\w-]+\.)*noreply\.github\.com\b|example\.)[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b',
    'パソコンのユーザー名が入ったパス': r'(?:/Users|/home)/(?!runner\b)[\w.-]+|[A-Z]:\\Users\\[\w.-]+',
    '秘密鍵': r'-----BEGIN [A-Z ]*PRIVATE KEY-----',
    'JWT（HA の長期アクセストークンなど）': r'\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}',
    'GitHub のトークン': r'\b(?:gh[pousr]_\w{30,}|github_pat_\w{30,})',
    'AWS / Google / Slack / AI サービスの鍵': r'\b(?:(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[\w-]{35}|xox[abprs]-[\w-]{10,}|sk-[\w-]{20,})',
    '直に書いたパスワードや鍵': r'(?i)(?:password|passwd|secret|api_?key|token)["\']?\s*[:=]\s*["\']?(?!!secret\b)[^"\'\s,;(){}\[\]]{6,}',
    '文字にして埋め込んだ画像': r'data:image/[\w.+-]+;base64,',
}
RULES = {name: re.compile(pattern) for name, pattern in RULES.items()}
IMAGE = '画像など、文字で調べられないファイル'
NOREPLY = re.compile(r'\S+@users\.noreply\.github\.com|noreply@github\.com')
CHECKED = set()  # 自宅のものが写っていないと、目で確かめた画像のパス


def scan(text):
    return [name for name, rule in RULES.items() if rule.search(text)]


def scan_log(log):
    """`git log -p` の出力から、(コミット, 場所, 種類) を集める"""
    hits = []
    for entry in log.split('\x1e')[1:]:
        commit, _, body = entry.partition('\n')
        path, line = '', 0  # path が空の間は、コミットメッセージ
        for text in body.split('\n'):
            if text.startswith('diff --git '):
                path, line = text.split(' b/')[-1], 0
            elif not path:
                # 「Signed-off-by: 名前 <メール>」のような署名は、git の決まりごとなので見ない
                if not re.match(r'[A-Za-z-]+-by: ', text):
                    hits += [(commit, 'メッセージ', name) for name in scan(text)]
            elif text.startswith('@@ '):
                line = int(re.search(r'\+(\d+)', text).group(1))
            elif text.startswith('+'):
                hits += [(commit, f'{path}:{line}', name) for name in scan(text)]
                line += 1
            elif text.startswith('Binary files ') and path not in CHECKED:
                hits.append((commit, path, IMAGE))
    return list(dict.fromkeys(hits))


def scan_authors(log):
    """「コミット 作者のアドレス 記録した人のアドレス」の行から、本当のアドレスが入ったものを集める"""
    rows = [line.split(' ') for line in log.splitlines()]
    return [(commit, '作者', 'メールアドレス') for commit, *mails in rows if not all(map(NOREPLY.fullmatch, mails))]


def git_log(*args):
    return subprocess.run(['git', '-c', 'core.quotepath=off', 'log', *args, '--'],
                          check=True, capture_output=True).stdout.decode('utf-8', 'replace')


def main():
    commit = sys.argv[1] if len(sys.argv) > 1 else 'HEAD'
    hits = scan_log(git_log('-p', '-m', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--format=%x1e%h%n%B', commit))
    # 取り込んだ他の人のコミットには、その人のアドレスが入っている。作者を見るのは、まだ push していない分だけ
    hits += scan_authors(git_log('--format=%h %ae %ce', commit, '--not', '--remotes'))
    for where in hits:
        print('{} {}: {}'.format(*where))
    print(f'{len(hits)} か所に、公開してはいけないものがあります' if hits else '全コミットに、問題は見つかりませんでした')
    return 1 if hits else 0


if __name__ == '__main__':
    sys.exit(main())
