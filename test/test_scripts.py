import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import check_leaks  # noqa: E402
import release  # noqa: E402


class Release(unittest.TestCase):
    def version(self, *commits, tag='v1.2.3'):
        return release.next_version(tag, release.classify([c if isinstance(c, tuple) else (c, '') for c in commits]))

    def test_version(self):
        self.assertEqual(self.version('docs: x', tag=None), '1.0.0')
        self.assertEqual(self.version('fix: x'), '1.2.4')
        self.assertEqual(self.version('perf: x'), '1.2.4')
        self.assertEqual(self.version('fix: x', 'feat(kiosk): y'), '1.3.0')
        self.assertEqual(self.version('feat!: x'), '2.0.0')
        self.assertEqual(self.version(('fix: x', 'BREAKING CHANGE: y')), '2.0.0')
        self.assertIsNone(self.version('docs: x', 'ci: y', 'ただのメモ'))

    def test_notes(self):
        found = release.classify([('fix: mended', ''), ('feat: added', ''), ('ci: 内輪の話', '')])
        self.assertEqual(release.notes('v1.0.0', found), '## New features\n\n- added\n\n## Fixes\n\n- mended\n')

    def test_stamp(self):
        out = release.stamp(release.SOURCE.read_text('utf-8'), '9.8.7')
        self.assertIn("var VERSION = '9.8.7';", out)
        self.assertNotIn("'dev'", out)
        with self.assertRaises(SystemExit):
            release.stamp('', '1.0.0')


class Leaks(unittest.TestCase):
    # このファイル自体が引っかからないよう、つなげて作る
    BAD = ['http://192.168.' + '0.2:8123', '10.0' + '.0.5', '8.8.8' + '.8', '2001:4860' + ':4860::8888',
           'aa:bb:cc:' + 'dd:ee:ff', 'http://printer' + '.local', 'printer.home' + '.arpa', 'http://nas' + ':5000',
           'home.duck' + 'dns.org', 'https://hooks.nabu' + '.casa/x', '"latitude": ' + '48.85', 'lat: ' + '48.85',
           '48.85837, ' + '2.29448', '151.21530, ' + '-33.85678', '〒100' + '-0001', '東京都' + '千代田区',
           '03-1234' + '-5678', '080' + '00000000', '+81' + '-80-0000-0000', 'me@' + 'mail.test', '/Users/' + 'someone/x',
           '-----BEGIN ' + 'PRIVATE KEY-----', 'eyJ' + 'a' * 12 + '.eyJ' + 'b' * 12 + '.' + 'c' * 12, 'ghp_' + 'a' * 36,
           'password' + ': "hunter22"', 'wifi_pass' + 'word: hunter22', 'to' + 'ken: abcdef123456', 'data:image/png;' + 'base64,AA']
    GOOD = ['http://127.0.0.1:8765/', 'http://localhost:8765/', 'http://192.0.2.1/', 'Chrome/140.0.0.0 Safari/537.36',
            'http://homeassistant.local:8123', 'settings.local.json', 'el.localName', '2027-01-01 14:30:00', 'M7.41,8.58L12,13.17',
            'v1.2.3', 'version 10.15.7', '1+name@users.noreply.github.com', 'noreply@github.com', 'git@github.com:a/b.git',
            'uses: actions/checkout@v7', '/home/runner/work', 'password: !secret mqtt', 'GH_TOKEN: ${{ github.token }}']

    def test_scan(self):
        for text in self.BAD:
            self.assertTrue(check_leaks.scan(text), text)
        for text in self.GOOD:
            self.assertFalse(check_leaks.scan(text), text)

    def test_log(self):
        """メッセージ・足された行・画像は見て、消された行と署名は見ない"""
        log = ['\x1eabc1234', 'fix: 直す', '', '- 10.0' + '.0.5 をやめる', 'Signed-off-by: x <me@' + 'mail.test>', '',
               'diff --git a/a.md b/a.md', '--- a/a.md', '+++ b/a.md', '@@ -4 +4,2 @@', '-10.0' + '.0.9', '+ok', '+me@' + 'mail.test',
               'diff --git a/x.png b/x.png', 'Binary files /dev/null and b/x.png differ', '']
        self.assertEqual(check_leaks.scan_log('\n'.join(log)), [
            ('abc1234', 'メッセージ', 'IP アドレス'),
            ('abc1234', 'a.md:5', 'メールアドレス'),
            ('abc1234', 'x.png', check_leaks.IMAGE)])

    def test_authors(self):
        log = ('abc1234 1+a@users.noreply.github.com noreply@github.com\n'
               'def5678 me@' + 'mail.test 1+a@users.noreply.github.com\n')
        self.assertEqual(check_leaks.scan_authors(log), [('def5678', '作者', 'メールアドレス')])


if __name__ == '__main__':
    unittest.main()
