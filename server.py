#!/usr/bin/env python3
"""Petit serveur local (aucune dépendance). Usage : python3 server.py [--no-open]"""
import http.server, os, posixpath, sys, threading, urllib.parse, urllib.request, webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", 8765))
URL = "http://localhost:%d/" % PORT


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
                      ".geojson": "application/json", ".gpx": "application/gpx+xml", ".pbf": "application/x-protobuf", ".webmanifest": "application/manifest+json"}

    def translate_path(self, path):
        clean = posixpath.normpath(urllib.parse.unquote(path.split("?")[0].split("#")[0]))
        self.directory = os.path.join(ROOT, "docs")
        return super().translate_path(clean)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-App", "arcs3d")
        super().end_headers()

    def log_message(self, fmt, *args):
        if len(args) > 1 and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # le navigateur demande beaucoup de fichiers d'un coup
    daemon_threads = True


def main():
    show = "--no-open" not in sys.argv
    try:
        srv = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        try:
            ours = urllib.request.urlopen(URL, timeout=3).headers.get("X-App") == "arcs3d"
        except Exception:
            ours = False
        if not ours:
            sys.exit("Le port %d est occupé par un autre programme." % PORT)
        print("L'app est déjà lancée :", URL)
        if show:
            webbrowser.open(URL)
        return
    print("Les Arcs 3D est ouvert sur %s\nLaissez cette fenêtre ouverte ; fermez-la pour quitter." % URL, flush=True)
    if show:
        threading.Timer(0.4, webbrowser.open, (URL,)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
