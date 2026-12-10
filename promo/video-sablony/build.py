"""Inline the assets into template.html -> story.html (Instagram story, 1080 x 1920, 15 s)."""
import base64
import pathlib
import re

HERE = pathlib.Path(__file__).parent
MIME = {".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf"}
html = (HERE / "template.html").read_text(encoding="utf-8")
for name in set(re.findall(r"%%([\w.-]+)%%", html)):
    f = HERE / "assets" / name if "." in name else next((HERE / "assets").glob(name + ".*"))
    uri = f"data:{MIME[f.suffix]};base64," + base64.b64encode(f.read_bytes()).decode()
    html = html.replace(f"%%{name}%%", uri)
assert "%%" not in html
(HERE / "story.html").write_text(html, encoding="utf-8")
print("story.html", len(html) // 1024, "KB")
