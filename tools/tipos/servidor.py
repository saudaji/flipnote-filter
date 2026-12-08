from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

class Banco(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = urlparse(path).path
        files = {'/tipos/': 'index.html', '/tipos/index.html': 'index.html', '/tipos/banco.js': 'banco.js'}
        if p in files:
            return str(Path(self.directory).parent / 'tools' / 'tipos' / files[p])
        return super().translate_path(path)

if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 8812), partial(Banco, directory=str(Path.cwd()))).serve_forever()
