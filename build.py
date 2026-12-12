import argparse
import re
import sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
SRC_JS = ROOT / "src" / "bookmarklet.js"
APP_JS = ROOT / "app.js"
START_MARK = "/* BOOKMARKLET_START */"
END_MARK = "/* BOOKMARKLET_END */"


def minify_js(code: str) -> str:
    out = []
    i = 0
    n = len(code)
    prev_sig = ""

    def can_precede_regex(ch: str) -> bool:
        return ch in ("", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "\n")

    while i < n:
        ch = code[i]

        if ch in ("'", '"', "`"):
            quote_ch = ch
            buf = [ch]
            i += 1
            while i < n:
                c = code[i]
                buf.append(c)
                if c == "\\":
                    i += 1
                    if i < n:
                        buf.append(code[i])
                elif c == quote_ch:
                    i += 1
                    break
                i += 1
            token = "".join(buf)
            if quote_ch == "`":
                token = re.sub(r"\n\s+", " ", token)
            out.append(token)
            prev_sig = quote_ch
            continue

        if ch == "/" and i + 1 < n and code[i + 1] == "/":
            i += 2
            while i < n and code[i] != "\n":
                i += 1
            continue

        if ch == "/" and i + 1 < n and code[i + 1] == "*":
            i += 2
            while i + 1 < n and not (code[i] == "*" and code[i + 1] == "/"):
                i += 1
            i += 2
            continue

        if ch == "/" and can_precede_regex(prev_sig):
            buf = [ch]
            i += 1
            in_class = False
            while i < n:
                c = code[i]
                buf.append(c)
                if c == "\\":
                    i += 1
                    if i < n:
                        buf.append(code[i])
                elif c == "[":
                    in_class = True
                elif c == "]" and in_class:
                    in_class = False
                elif c == "/" and not in_class:
                    i += 1
                    break
                i += 1
            while i < n and code[i].isalpha():
                buf.append(code[i])
                i += 1
            out.append("".join(buf))
            prev_sig = "/"
            continue

        if ch.isspace():
            had_nl = ch == "\n"
            while i < n and code[i].isspace():
                if code[i] == "\n":
                    had_nl = True
                i += 1
            if not out:
                continue
            nxt = code[i] if i < n else ""
            prev_char = out[-1][-1]
            if (prev_char.isalnum() or prev_char in "_$") and (nxt.isalnum() or nxt in "_$"):
                out.append(" ")
            elif had_nl and prev_char not in "{([;,?:+-*/=&|!<>" and nxt not in "})];,?:.":
                out.append("\n")
            continue

        out.append(ch)
        prev_sig = ch
        i += 1

    return "".join(out).strip()


def build_uri() -> str:
    raw = SRC_JS.read_text(encoding="utf-8")
    minified = minify_js(raw)
    # Encode characters unsafe inside href="javascript:..." or URL fragment parsing (#, %, newlines)
    return "javascript:" + quote(minified, safe="()-_.*!~'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:;,+/[]{}=")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    uri = build_uri()
    if not APP_JS.exists():
        print(f"Missing {APP_JS}", file=sys.stderr)
        return 1

    app_text = APP_JS.read_text(encoding="utf-8")
    pattern = re.compile(
        re.escape(START_MARK) + r".*?" + re.escape(END_MARK),
        flags=re.DOTALL,
    )
    replacement = f'{START_MARK}\nconst BOOKMARKLET_URI = "{uri}";\n{END_MARK}'

    if not pattern.search(app_text):
        print("Markers not found in app.js", file=sys.stderr)
        return 1

    updated = pattern.sub(lambda _: replacement, app_text, count=1)

    if args.check:
        if updated != app_text:
            print("app.js bookmarklet bundle is out of date. Run python build.py.", file=sys.stderr)
            return 1
        print(f"OK: bookmarklet URI synced ({len(uri)} bytes)")
        return 0

    APP_JS.write_text(updated, encoding="utf-8")
    print(f"Updated app.js ({len(uri)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
