"""Check the public HTTPS Wiki against its manifest, canonical redirect and unchanged game entry."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import urllib.error
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def check(artifact: Path) -> dict:
    manifest = json.loads((artifact / 'wiki.manifest.json').read_text(encoding='utf-8'))
    opener = urllib.request.build_opener(NoRedirect())
    redirects = []
    for suffix in ('', '?from=wiki-release-check'):
        try:
            opener.open('https://czcit.online/wiki' + suffix, timeout=15).close()
            raise AssertionError('Missing canonical redirect')
        except urllib.error.HTTPError as error:
            assert error.code == 308
            assert error.headers['Location'] == 'https://czcit.online/wiki/' + suffix
            redirects.append({'status': error.code, 'location': error.headers['Location']})

    def verify(record):
        path = record['path']
        url = 'https://czcit.online/wiki/' + ('' if path == 'index.html' else path)
        request = urllib.request.Request(url, headers={'Accept-Encoding': 'identity'})
        with urllib.request.urlopen(request, timeout=25) as response:
            data = response.read()
            assert response.status == 200
            assert len(data) == record['bytes'] and hashlib.sha256(data).hexdigest() == record['sha256'], path
            mime = response.headers.get('Content-Type', '')
            expected = 'text/html' if path == 'index.html' else 'image/png' if path.endswith('.png') else 'image/jpeg'
            assert mime.startswith(expected), (path, mime)
            return {'path': path, 'status': response.status, 'type': mime,
                    'cache': response.headers.get('Cache-Control'), 'edge': response.headers.get('CF-Cache-Status')}

    with ThreadPoolExecutor(max_workers=4) as pool:
        files = list(pool.map(verify, manifest['files']))
    try:
        urllib.request.urlopen('https://czcit.online/wiki/img/__wiki_missing__.png', timeout=15).close()
        raise AssertionError('Missing image must be 404')
    except urllib.error.HTTPError as error:
        assert error.code == 404
    with urllib.request.urlopen('https://czcit.online/', timeout=15) as response:
        game_hash = hashlib.sha256(response.read()).hexdigest()
    deployment = json.loads((artifact / 'deployment.json').read_text(encoding='utf-8'))
    assert game_hash == deployment['before']['gameIndexSha256']
    with urllib.request.urlopen('https://czcit.online/campus/api/health', timeout=15) as response:
        assert json.load(response).get('ok') is True
    report = {'release': manifest['release'], 'redirects': redirects, 'files': files,
              'missingStatus': 404, 'gameIndexUnchanged': True, 'gameHealth': True}
    (artifact / 'public-verification.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return {'release': manifest['release'], 'verifiedPublicFiles': len(files), 'missingStatus': 404,
            'gameIndexUnchanged': True, 'gameHealth': True}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifact', type=Path)
    print(json.dumps(check(parser.parse_args().artifact)))
