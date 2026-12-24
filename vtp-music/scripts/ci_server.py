"""Máy chủ thử nghiệm: hỗ trợ Range và ETag như máy chủ thật, giới hạn file .wav ở 3 MB/s để kịp ngắt mạng giữa chừng."""
import http.server, mimetypes, os, re, sys, time, urllib.parse
ROOT, LOG = sys.argv[1], open(sys.argv[2], "a", buffering=1)
mimetypes.add_type("video/webm", ".webm"); mimetypes.add_type("audio/x-wav", ".wav")
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = os.path.join(ROOT, os.path.basename(urllib.parse.unquote(self.path)))
        if not os.path.isfile(p): return self.send_error(404)
        size = os.path.getsize(p); m = re.match(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        a, z = (int(m[1]), min(int(m[2] or size - 1), size - 1)) if m else (0, size - 1)
        self.send_response(206 if m else 200); self.send_header("Content-Type", mimetypes.guess_type(p)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(z - a + 1)); self.send_header("ETag", f'"{size}"')
        if m: self.send_header("Content-Range", f"bytes {a}-{z}/{size}")
        self.end_headers(); n = 0
        try:
            with open(p, "rb") as f:
                f.seek(a); left = z - a + 1
                while left:
                    b = f.read(min(65536, left)); self.wfile.write(b); left -= len(b); n += len(b)
                    if p.endswith(".wav"): time.sleep(65536 / 3e6)
        except OSError: pass
        LOG.write(f"{os.path.basename(p)} từ={a} gửi={n}/{z - a + 1}\n")
http.server.ThreadingHTTPServer(("", 8000), H).serve_forever()
