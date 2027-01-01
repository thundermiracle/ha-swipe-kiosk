#!/usr/bin/env python3
"""プラグインのテストを、画面を出さない Chrome で流す。追加で入れるものはない。

  python3 test/run.py          流して結果を出す
  python3 test/run.py --serve  http://127.0.0.1:8765/test/ を自分のブラウザーで見る
"""
import json
import os
import queue
import shutil
import subprocess
import sys
import tempfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

ROOT = Path(__file__).resolve().parent.parent
BROWSERS = [os.environ.get('CHROME'), 'google-chrome', 'chromium',
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser']
results = queue.Queue()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory=str(ROOT))

    def translate_path(self, path):
        # プラグインは URL の先頭でダッシュボードを見分けるので、HA と同じパスで出す
        return str(ROOT / 'test' / 'frame.html') if path.startswith('/lovelace/') else super().translate_path(path)

    def do_POST(self):
        results.put(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


def main():
    serve = '--serve' in sys.argv
    server = ThreadingHTTPServer(('127.0.0.1', 8765 if serve else 0), Handler)
    url = f'http://127.0.0.1:{server.server_port}/test/'
    if serve:
        print(url, flush=True)
        return server.serve_forever()
    Thread(target=server.serve_forever, daemon=True).start()
    chrome = next((p for p in map(shutil.which, filter(None, BROWSERS)) if p), None)
    if not chrome:
        sys.exit('Chrome が見つかりません。環境変数 CHROME に場所を書いてください')
    profile = tempfile.mkdtemp()
    browser = subprocess.Popen([chrome, '--headless=new', '--no-first-run', '--window-size=1400,1000',
                                f'--user-data-dir={profile}', url],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        found = results.get(timeout=120)
    except queue.Empty:
        sys.exit('120 秒待っても、テストが終わりませんでした')
    finally:
        browser.terminate()
        browser.wait(10)
        shutil.rmtree(profile, ignore_errors=True)
    for r in found:
        print(('✗ ' if r['error'] else '✓ ') + r['name'] + (f" — {r['error']}" if r['error'] else ''))
    failed = sum(1 for r in found if r['error'])
    print(f'{len(found)} 件中 {failed} 件失敗')
    sys.exit(1 if failed or not found else 0)


if __name__ == '__main__':
    main()
