"""Phone check-in for MLGW Family Feud over Wi-Fi or an HTTPS tunnel."""

import argparse
import html
import ipaddress
import json
import re
import secrets
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock, Thread
from urllib.parse import urlsplit


PORT = 8766
TUNNEL_PORT = 8767
ROOT = Path(__file__).resolve().parent
PLAYER_ID = re.compile(r"[a-f0-9]{32}\Z")


def wifi_address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        # The routing lookup selects an interface without sending a datagram.
        probe.connect(("192.0.2.1", 80))
        return probe.getsockname()[0]


def field_product(left, right):
    value = 0
    while right:
        if right & 1:
            value ^= left
        right >>= 1
        left <<= 1
        if left & 256:
            left ^= 0x11D
    return value


def error_codewords(data):
    divisor = [0] * 25 + [1]
    root = 1
    for _ in divisor:
        for index, coefficient in enumerate(divisor):
            divisor[index] = field_product(coefficient, root)
            if index + 1 < len(divisor):
                divisor[index] ^= divisor[index + 1]
        root = field_product(root, 2)

    remainder = [0] * len(divisor)
    for byte in data:
        factor = byte ^ remainder.pop(0)
        remainder.append(0)
        for index, coefficient in enumerate(divisor):
            remainder[index] ^= field_product(coefficient, factor)
    return remainder


def qr_svg(url):
    # ISO/IEC 18004 Version 5-L, byte mode, mask pattern 0.
    # https://nuintun.github.io/qrcode/spec/ISO-IEC-18004-2015.pdf
    payload = url.encode("ascii")
    if len(payload) > 106:
        raise ValueError("The join URL is too long for this QR code.")
    bits = f"0100{len(payload):08b}" + "".join(f"{byte:08b}" for byte in payload) + "0000"
    codewords = [int(bits[index:index + 8], 2) for index in range(0, len(bits), 8)]
    codewords.extend(0xEC if index % 2 == 0 else 0x11 for index in range(108 - len(codewords)))
    data = "".join(f"{byte:08b}" for byte in codewords + error_codewords(codewords)) + "0" * 7

    size = 37
    modules = [[None] * size for _ in range(size)]

    def place(x, y, dark):
        if 0 <= x < size and 0 <= y < size:
            modules[y][x] = bool(dark)

    for index in range(size):
        place(6, index, index % 2 == 0)
        place(index, 6, index % 2 == 0)
    for center_x, center_y in ((3, 3), (size - 4, 3), (3, size - 4)):
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                place(center_x + dx, center_y + dy, max(abs(dx), abs(dy)) not in (2, 4))
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            place(30 + dx, 30 + dy, max(abs(dx), abs(dy)) != 1)

    format_bits = 0x77C4  # Error correction L and mask 0, including format mask.
    format_cells = [(8, y) for y in range(6)] + [(8, 7), (8, 8), (7, 8)]
    format_cells += [(14 - index, 8) for index in range(9, 15)]
    for index, (x, y) in enumerate(format_cells):
        place(x, y, format_bits >> index & 1)
    for index in range(8):
        place(size - 1 - index, 8, format_bits >> index & 1)
    for index in range(8, 15):
        place(8, size - 15 + index, format_bits >> index & 1)
    place(8, size - 8, True)

    index = 0
    for right in range(size - 1, 0, -2):
        if right <= 6:
            right -= 1
        upward = (right + 1) & 2 == 0
        for row in range(size):
            y = size - 1 - row if upward else row
            for x in (right, right - 1):
                if modules[y][x] is None:
                    place(x, y, (data[index] == "1") ^ ((x + y) % 2 == 0))
                    index += 1
    assert index == len(data)

    path = "".join(f"M{x + 4},{y + 4}h1v1h-1z" for y, row in enumerate(modules) for x, dark in enumerate(row) if dark)
    dimension = size + 8
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dimension} {dimension}" shape-rendering="crispEdges"><rect width="{dimension}" height="{dimension}" fill="white"/><path d="{path}" fill="black"/></svg>'


def page(mode, join_url):
    online = str(join_url.startswith("https://")).lower()
    if mode == "host":
        url = html.escape(join_url, quote=True)
        instructions = (
            "Scan with your phone camera. Mobile data or Wi-Fi both work."
            if join_url.startswith("https://")
            else "Connect to the event Wi-Fi, then scan with your phone camera."
        )
        content = f'''<h1>Scan to join a team</h1>
          <div class="qr-display"><div>
            <p>{instructions}</p>
            <p id="connection" role="status">Connecting to the game…</p>
            <img class="join-qr" src="/qr.svg" alt="QR code for the team check-in link">
            <p><a href="{url}" target="_blank" rel="noopener">{url}</a></p>
            <button id="check-in-fullscreen" type="button" class="small-button">Full screen</button>
          </div><section id="qr-rosters" class="qr-rosters" aria-labelledby="qr-teams-title" hidden>
            <h2 id="qr-teams-title">Assigned teams</h2><div id="qr-teams" class="roster-teams"></div>
          </section></div>'''
    else:
        content = '''<h1>Join a team</h1>
          <form id="join-form"><label for="name">Your name</label>
          <input id="name" name="name" autocomplete="name" maxlength="60" required>
          <button type="submit" class="primary">Join game</button></form><p id="connection" role="status"></p>'''
    screen_classes = "join-screen check-in-display" if mode == "host" else "join-screen"
    roster_script = '<script defer src="/check-in-rosters.js"></script>' if mode == "host" else ""
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <meta name="theme-color" content="#230f17">
      <title>MLGW Family Feud · Team check-in</title><link rel="stylesheet" href="/styles.css?v=red-and-green">
      {roster_script}<script defer src="/check-in.js?v=qr-rosters"></script></head><body data-check-in="{mode}" data-online="{online}">
      <main class="{screen_classes}"><section class="join-card"><div class="round-label">MLGW Family Feud</div>{content}</section></main></body></html>'''


class CheckInServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, advertised_address, port=PORT, bind_address="0.0.0.0", public_url=None):
        super().__init__((bind_address, port), CheckInHandler)
        local_port = self.server_port
        self.check_in = self
        self.guest_only = False
        self.host_header = f"127.0.0.1:{local_port}"
        self.public_origin = public_url or f"http://{advertised_address}:{local_port}"
        self.public_header = urlsplit(self.public_origin).netloc
        self.join_path = f"/{secrets.token_hex(8)}"
        self.join_url = f"{self.public_origin}{self.join_path}"
        try:
            self.qr = qr_svg(self.join_url)
        except ValueError:
            self.server_close()
            raise
        self.players = {}
        self.lock = Lock()


class CheckInHandler(BaseHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass

    def write(self, status, content, content_type="application/json; charset=utf-8"):
        body = content.encode("utf-8") if isinstance(content, str) else content
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def json(self, status, value):
        self.write(status, json.dumps(value))

    def allowed_host(self):
        host = self.headers.get("Host")
        check_in = self.server.check_in
        if self.server.guest_only:
            return host == check_in.public_header
        return host in (check_in.host_header, check_in.public_header)

    def host_only(self):
        return (
            not self.server.guest_only
            and self.client_address[0] == "127.0.0.1"
            and self.headers.get("Host") == self.server.check_in.host_header
        )

    def do_GET(self):
        path = urlsplit(self.path).path
        check_in = self.server.check_in
        if not self.allowed_host():
            self.send_error(403)
        elif path == check_in.join_path:
            self.write(200, page("join", check_in.join_url), "text/html; charset=utf-8")
        elif path in ("/", "/host") and self.host_only():
            self.write(200, page("host", check_in.join_url), "text/html; charset=utf-8")
        elif path in (
            "/index.html", "/game.js", "/questions.js",
            "/check-in-config.js", "/online-check-in.js", "/check-in-qr.js",
        ) and self.host_only():
            kind = "text/html" if path.endswith(".html") else "text/javascript"
            self.write(200, (ROOT / path[1:]).read_bytes(), f"{kind}; charset=utf-8")
        elif path == "/qr.svg" and self.host_only():
            self.write(200, check_in.qr, "image/svg+xml")
        elif path in ("/check-in.js", "/check-in-rosters.js", "/styles.css"):
            kind = "text/javascript" if path.endswith(".js") else "text/css"
            self.write(200, (ROOT / path[1:]).read_bytes(), f"{kind}; charset=utf-8")
        elif path == "/winter-woodland.jpg":
            self.write(200, (ROOT / path[1:]).read_bytes(), "image/jpeg")
        elif path == "/host/players" and self.host_only():
            with check_in.lock:
                records = [{"id": key, "name": player["name"], "pending": not player["processed"]} for key, player in check_in.players.items()]
            self.json(200, records)
        elif path.startswith(f"{check_in.join_path}/players/"):
            player_id = path.rsplit("/", 1)[-1]
            with check_in.lock:
                player = check_in.players.get(player_id)
                response = self.player_response(player) if player else {"error": "Check-in not found."}
            self.json(200 if player else 404, response)
        else:
            self.send_error(404)

    def do_POST(self):
        check_in = self.server.check_in
        origin = f"http://{check_in.host_header}" if self.host_only() else check_in.public_origin
        if not self.allowed_host() or self.headers.get("Origin") != origin:
            self.send_error(403)
            return
        path = urlsplit(self.path).path
        if path != f"{check_in.join_path}/players" and not (path == "/host/teams" and self.host_only()):
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 512_000:
                raise ValueError
            data = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeError):
            self.json(400, {"error": "Invalid check-in request."})
            return
        if path == "/host/teams":
            self.set_teams(data)
        else:
            self.register(data)

    @staticmethod
    def player_response(player):
        return {"processed": player["processed"], "team": player["team"]}

    def register(self, data):
        name = data.get("name") if isinstance(data, dict) else None
        player_id = data.get("id") if isinstance(data, dict) else None
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 60 or not isinstance(player_id, str) or not PLAYER_ID.fullmatch(player_id):
            self.json(400, {"error": "Enter a name between 1 and 60 characters."})
            return
        check_in = self.server.check_in
        with check_in.lock:
            players = check_in.players
            if player_id not in players and len(players) >= 2000:
                response = {"error": "Check-in is full. Ask the host to add you."}
            else:
                player = players.setdefault(player_id, {"name": name.strip(), "processed": False, "team": None})
                response = self.player_response(player)
        self.json(409 if "error" in response else 200, response)

    def set_teams(self, data):
        if not isinstance(data, list):
            self.json(400, {"error": "Invalid team assignments."})
            return
        check_in = self.server.check_in
        with check_in.lock:
            for assignment in data:
                if not isinstance(assignment, dict) or not isinstance(assignment.get("id"), str):
                    continue
                player = check_in.players.get(assignment["id"])
                team = assignment.get("team")
                if player and (team is None or isinstance(team, str) and 1 <= len(team) <= 24):
                    player.update(processed=True, team=team)
        self.json(200, {"ok": True})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    connection = parser.add_mutually_exclusive_group()
    connection.add_argument("--address", type=ipaddress.IPv4Address, help="laptop's Wi-Fi IPv4 address for the QR code")
    connection.add_argument("--public-url", help="public HTTPS origin for the guest check-in tunnel")
    parser.add_argument("--port", type=int, default=PORT, help=f"local check-in port (default: {PORT})")
    parser.add_argument("--tunnel-port", type=int, default=TUNNEL_PORT, help=f"loopback port for tunnel traffic (default: {TUNNEL_PORT})")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("--port must be between 1024 and 65535")
    public_url = args.public_url.rstrip("/") if args.public_url else None
    if public_url:
        if not re.fullmatch(r"https://[a-z0-9-]+(?:\.[a-z0-9-]+)+", public_url, re.IGNORECASE):
            parser.error("--public-url must be an HTTPS origin, with no path, query, or port")
        public_url = public_url.lower()
        if not 1024 <= args.tunnel_port <= 65535 or args.tunnel_port == args.port:
            parser.error("--tunnel-port must be between 1024 and 65535 and different from --port")

    try:
        address = None if public_url else str(args.address or wifi_address())
        bind_address = "127.0.0.1" if public_url else "0.0.0.0"
        with CheckInServer(address, args.port, bind_address, public_url) as server:
            if public_url:
                with ThreadingHTTPServer(("127.0.0.1", args.tunnel_port), CheckInHandler) as guest_server:
                    guest_server.check_in = server
                    guest_server.guest_only = True
                    Thread(target=guest_server.serve_forever, daemon=True).start()
                    try:
                        run_host(server)
                    finally:
                        guest_server.shutdown()
            else:
                run_host(server)
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError) as error:
        parser.exit(1, f"Could not start check-in: {error}\n")


def run_host(server):
    print(f"Host QR service: http://{server.host_header}/host", flush=True)
    print(f"Phone check-in: {server.join_url}", flush=True)
    print("Open Team check-in > Open QR screen in the host game. Press Ctrl+C here to stop check-in.", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
