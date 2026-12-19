#!/usr/bin/env python3
"""Local server for Lumen Photo Editor. Serves this folder on 127.0.0.1 only."""
import http.server, os, socket, subprocess, sys, threading, webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' blob: data:; connect-src 'self' blob: data:; worker-src 'self' blob:; font-src 'self' data:")

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript'}
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header('Content-Security-Policy', CSP)   # nothing in the app may talk to the internet
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a):
        pass

def main():
    no_open = '--no-open' in sys.argv
    port = next((int(a) for a in sys.argv[1:] if a.isdigit()), 4747)
    for p in range(port, port + 30):
        try:
            srv = http.server.ThreadingHTTPServer(('127.0.0.1', p), Handler)
            break
        except OSError:
            continue
    else:
        sys.exit('No free port found')
    url = f'http://127.0.0.1:{p}/'
    print(f'Lumen Photo Editor is running at {url}\nKeep this window open while you edit. Press Ctrl+C to quit.')
    if not no_open:
        def launch():
            chrome = '/Applications/Google Chrome.app'
            if sys.platform == 'darwin' and os.path.exists(chrome):
                subprocess.Popen(['open', '-na', chrome, '--args', f'--app={url}'])
            else:
                webbrowser.open(url)
        threading.Timer(0.4, launch).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass

if __name__ == '__main__':
    main()
