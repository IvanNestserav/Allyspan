#!/usr/bin/env python3
"""Build Allyspan's static search indexes. Run from a checkout; no network needed."""
import argparse
from collections import defaultdict
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re

LOCALES = ("en", "es", "zh-hans")
ROOT = Path(__file__).resolve().parent.parent

class Text(HTMLParser):
    blocked = {"script", "style", "svg", "template", "nav", "footer", "noscript"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ignore = []
        self.text = []

    def handle_starttag(self, tag, attrs):
        if tag in self.blocked:
            self.ignore.append(tag)
        elif not self.ignore and tag in {"p", "div", "section", "li", "br", "summary", "h1", "h2", "h3"}:
            self.text.append(" ")

    def handle_endtag(self, tag):
        if self.ignore and tag == self.ignore[-1]:
            self.ignore.pop()
        elif not self.ignore and tag in {"p", "div", "section", "li", "summary", "h1", "h2", "h3"}:
            self.text.append(" ")

    def handle_data(self, data):
        if not self.ignore:
            self.text.append(data)

def clean(fragment):
    p = Text()
    p.feed(fragment)
    return " ".join("".join(p.text).split())

def meta_value(source, name):
    for tag in re.findall(r"<meta\b[^>]*>", source, re.I):
        attrs = dict((k.lower(), unescape(v)) for k, _, v in re.findall(r"""([\w:-]+)\s*=\s*(['"])(.*?)\2""", tag))
        if attrs.get("name", "").lower() == name:
            return attrs.get("content", "")
    return ""

def extract(pattern, source):
    m = re.search(pattern, source, re.I | re.S)
    return clean(m[1]) if m else ""

def compact(s, n):
    if len(s) <= n:
        return s
    cut = s[:n].rsplit(" ", 1)[0]
    return cut if len(cut) >= n * .8 else s[:n]

def gather():
    entries = defaultdict(list)
    for file in sorted(ROOT.rglob("*.html")):
        path = file.relative_to(ROOT).as_posix()
        if path == "404.html" or not path.endswith("index.html") or any(p.startswith(".") for p in file.relative_to(ROOT).parts):
            continue
        source = file.read_text(encoding="utf-8")
        if "noindex" in meta_value(source, "robots").lower() or re.search(r"""http-equiv\s*=\s*['"]refresh""", source, re.I):
            continue
        if path in {"home/index.html", "intake/confirmation/index.html", "programs/benefits-intake/thank-you/index.html"}:
            continue
        bits = path.split("/")
        lang = bits[0] if bits[0] in LOCALES[1:] else "en"
        url = "/" + path.removesuffix("index.html")
        h1 = extract(r"<h1\b[^>]*>(.*?)</h1>", source)
        title = extract(r"<title\b[^>]*>(.*?)</title>", source) or h1
        description = meta_value(source, "description")
        if not title:
            continue
        main = re.search(r"<main\b[^>]*>(.*?)</main>", source, re.I | re.S)
        main_html = main[1] if main else source.split("</head>", 1)[-1]
        body = clean(main_html)
        slug = " ".join(re.split(r"[/_-]+", url))
        is_program = url in {"/programs/", "/es/programs/", "/zh-hans/programs/"}
        # Long guide topics are separate results with their own headings and links.
        root_body = compact(body, 2600 if is_program else 9000)
        heading = h1 or title
        entries[lang].append([url, heading, compact(description or title, 155), title + " " + slug, root_body, False])
        if not is_program:
            continue
        for m in re.finditer(r"<details\b([^>]*)>(.*?)</details>", main_html, re.I | re.S):
            attrs, detail = m.groups()
            index = re.search(r"""\bdata-index\s*=\s*['"](\d+)['"]""", attrs)
            title = extract(r"<summary\b[^>]*>(.*?)</summary>", detail)
            extra = re.search(r'\bid="(beside-extra-\d+)"', attrs)
            if not (index or extra) or not title:
                continue
            anchor = f"beside-topic-{index[1]}" if index else extra[1]
            a = re.search(r"""\bdata-alias\s*=\s*"([^"]*)""", attrs)
            alias = unescape(a[1]) if a else ""
            detail_text = clean(re.sub(r"<summary\b[^>]*>.*?</summary>", "", detail, count=1, flags=re.I|re.S))
            # Common words and abbreviations for the food overview.
            if index and index[1] == "0":
                alias += " food groceries pantry pantries meals hunger NY SNAP WIC comida alimentos despensa 食物 食品 食物银行"
            entries[lang].append([f"{url}#{anchor}", title, compact(detail_text, 148), alias, compact(detail_text, 2200), True])
    for lang in LOCALES:
        current = {r[0].removeprefix("/" + lang) if lang != "en" else r[0] for r in entries[lang]}
        fallback = [r for r in entries["en"] if not r[-1] and r[0] not in current] if lang != "en" else []
        yield lang, entries[lang] + fallback

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="Exit nonzero if a committed index is stale")
    options = parser.parse_args()
    for lang, records in gather():
        target = ROOT / "assets" / f"site-search-index-{lang}.js"
        out = ("/* Generated by scripts/build-site-search.py; public content only. */\n"
               "window.AllyspanPublicIndex = " + json.dumps(records, ensure_ascii=False, separators=(",",":")) + ";\n")
        if options.check:
            if not target.is_file() or target.read_text(encoding="utf-8") != out:
                raise SystemExit(f"Stale index: {target.relative_to(ROOT)}")
        else:
            target.write_text(out, encoding="utf-8")
        print(f"{lang}: {len(records)} entries; {len(out.encode('utf-8'))} bytes")

if __name__ == "__main__":
    main()
