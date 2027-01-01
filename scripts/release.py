#!/usr/bin/env python3
"""前の Release からのコミットを見て次の番号を決め、out/ に配布物と更新内容を書く。

  feat → 1.1.0 / fix・perf → 1.0.1 / 「!」か BREAKING CHANGE → 2.0.0 / ほか → Release なし
"""
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'dist' / 'swipe-kiosk.js'
HEADER = re.compile(r'^(\w+)(?:\([^)]*\))?(!)?: *(.+)$')
SECTIONS = (('breaking', 'Breaking changes'), ('feat', 'New features'), ('fix', 'Fixes'), ('perf', 'Improvements'))


def git(*args):
    return subprocess.run(['git', *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def latest_tag():
    tags = git('tag', '--merged', 'HEAD', '--sort=-v:refname', '--list', 'v*').split()
    return next((t for t in tags if re.fullmatch(r'v\d+\.\d+\.\d+', t)), None)


def commits_since(tag):
    log = git('log', '--no-merges', '--format=%s%x1f%b%x1e', *([f'{tag}..HEAD'] if tag else []))
    return [tuple(c.strip('\n').split('\x1f')) for c in log.split('\x1e') if c.strip()]


def classify(commits):
    """種類 -> 見出しの一覧。Release に関係しないコミットは捨てる。"""
    found = {}
    for subject, body in commits:
        m = HEADER.match(subject)
        if not m:
            continue
        kind, bang, text = m.groups()
        if bang or re.search(r'^BREAKING[ -]CHANGE:', body, re.M):
            kind = 'breaking'
        if kind in dict(SECTIONS):
            found.setdefault(kind, []).append(text)
    return found


def next_version(tag, found):
    if not tag:
        return '1.0.0'
    major, minor, patch = map(int, tag[1:].split('.'))
    if 'breaking' in found:
        return f'{major + 1}.0.0'
    if 'feat' in found:
        return f'{major}.{minor + 1}.0'
    return f'{major}.{minor}.{patch + 1}' if found else None


def notes(tag, found):
    if not tag:
        return 'First release.\n'
    return '\n'.join(f'## {title}\n\n' + ''.join(f'- {t}\n' for t in found[kind])
                     for kind, title in SECTIONS if kind in found)


def stamp(source, version):
    out, count = re.subn(r"var VERSION = 'dev';[^\n]*", f"var VERSION = '{version}';", source)
    if count != 1:
        raise SystemExit("dist/swipe-kiosk.js に VERSION = 'dev' が1つだけ必要です")
    return out


def main():
    tag = latest_tag()
    found = classify(commits_since(tag))
    version = next_version(tag, found)
    if not version:
        print(f'{tag} のあとに feat / fix / perf がないので、Release は作りません')
        return
    out = ROOT / 'out'
    out.mkdir(exist_ok=True)
    (out / SOURCE.name).write_text(stamp(SOURCE.read_text('utf-8'), version), 'utf-8')
    (out / 'notes.md').write_text(notes(tag, found), 'utf-8')
    print(f'{tag or "(なし)"} → v{version}')
    if 'GITHUB_OUTPUT' in os.environ:
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as f:
            f.write(f'version={version}\n')


if __name__ == '__main__':
    main()
