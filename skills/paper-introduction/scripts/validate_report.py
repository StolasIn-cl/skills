from __future__ import annotations

import argparse
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse


PLACEHOLDER = re.compile(r"\{\{[^}]+\}\}")
ID = re.compile(r'\bid="([^"]+)"')
ANCHOR = re.compile(r'<a[^>]+href="#([^"]+)"')
URL = re.compile(r'(?:href|src)="([^"]+)"')
RESOURCE_URL = re.compile(r'<(?:script|link)\b[^>]+(?:src|href)="([^"]+)"', re.IGNORECASE)
REQUIRED_IDS = {
    "summary",
    "background",
    "problem",
    "innovation",
    "technical",
    "code",
    "experiments",
    "limitations",
    "glossary",
}
APPROVED_CDN_HOSTS = {"cdnjs.cloudflare.com", "cdn.jsdelivr.net"}
VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
    "meta", "param", "source", "track", "wbr",
}


class ReportParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.stack: list[str] = []
        self.issues: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag not in VOID_TAGS:
            self.stack.append(tag)

    def handle_endtag(self, tag: str) -> None:
        if not self.stack:
            self.issues.append(f"unexpected closing tag </{tag}>")
            return
        expected = self.stack.pop()
        if expected != tag:
            self.issues.append(f"mismatched tag: expected </{expected}> but found </{tag}>")

    def close(self) -> None:
        super().close()
        if self.stack:
            self.issues.append(f"unclosed tags: {self.stack}")

    def error(self, message: str) -> None:  # pragma: no cover - compatibility hook
        raise ValueError(message)


def validate_report(source: str) -> list[str]:
    issues: list[str] = []
    if not source.lstrip().lower().startswith("<!doctype html>"):
        issues.append("missing HTML doctype")
    placeholders = sorted(set(PLACEHOLDER.findall(source)))
    if placeholders:
        issues.append(f"unresolved placeholders: {placeholders}")

    ids = ID.findall(source)
    if len(ids) != len(set(ids)):
        issues.append("duplicate HTML id")
    missing_ids = sorted(REQUIRED_IDS.difference(ids))
    if missing_ids:
        issues.append(f"missing required sections: {missing_ids}")
    missing_anchors = sorted(set(ANCHOR.findall(source)).difference(ids))
    if missing_anchors:
        issues.append(f"sidebar anchors have no target: {missing_anchors}")

    for target in URL.findall(source):
        if target.startswith("#"):
            continue
        parsed = urlparse(target)
        if not parsed.scheme and not parsed.netloc:
            if target.startswith(("/", "\\")) or ".." in Path(target).parts:
                issues.append(f"unsafe relative resource or link: {target}")
            continue
        if parsed.scheme != "https":
            issues.append(f"non-HTTPS external URL: {target}")

    for target in RESOURCE_URL.findall(source):
        parsed = urlparse(target)
        if not parsed.netloc:
            continue
        approved_path = (
            parsed.netloc == "cdnjs.cloudflare.com"
            and "/highlight.js/11.9.0/" in parsed.path
        ) or (
            parsed.netloc == "cdn.jsdelivr.net"
            and (
                "/npm/mermaid@11/" in parsed.path
                or "/npm/katex@0.16/" in parsed.path
            )
        )
        if parsed.netloc not in APPROVED_CDN_HOSTS or not approved_path:
            issues.append(f"unapproved runtime resource: {target}")

    for marker in (
        'data-theme="light"',
        'id="theme-toggle"',
        "mermaid.initialize",
        "renderMathInElement",
        "hljs.highlightAll",
        "@media print",
    ):
        if marker not in source:
            issues.append(f"missing runtime/layout marker: {marker}")

    try:
        report_parser = ReportParser()
        report_parser.feed(source)
        report_parser.close()
        issues.extend(report_parser.issues)
    except (ValueError, AssertionError) as error:
        issues.append(f"HTML parser error: {error}")
    return issues


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate a generated research casebook HTML")
    parser.add_argument("report", type=Path)
    args = parser.parse_args(argv)
    try:
        source = args.report.read_text(encoding="utf-8")
    except OSError as error:
        print(f"INVALID: cannot read report: {error}", file=sys.stderr)
        return 1
    issues = validate_report(source)
    if issues:
        print("INVALID research casebook", file=sys.stderr)
        for issue in issues:
            print(f"- {issue}", file=sys.stderr)
        return 1
    print(f"VALID research casebook: {args.report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
