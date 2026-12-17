from http.server import SimpleHTTPRequestHandler
from urllib.parse import urlsplit


class QuietHTTP(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def translate_path(self, path):
        # Match Cloudflare Pages' extensionless app URL on the local test server.
        if urlsplit(path).path == '/bag-lab/alpha':
            path = '/bag-lab/alpha.html'
        return super().translate_path(path)
