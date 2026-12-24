from __future__ import annotations

import re
import importlib.util
import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).parents[1]
SKILL = (ROOT / "SKILL.md").read_text(encoding="utf-8")
TEMPLATE = (ROOT / "assets" / "research-casebook.html").read_text(encoding="utf-8")
PLACEHOLDER = re.compile(r"\{\{([A-Z0-9_]+)\}\}")
ID = re.compile(r'\bid="([^"]+)"')
ANCHOR = re.compile(r'<a[^>]+href="#([^"]+)"')
URL = re.compile(r'https://[^"\']+')


def load_validator():
    path = ROOT / "scripts" / "validate_report.py"
    spec = importlib.util.spec_from_file_location("validate_report", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


class Parser(HTMLParser):
    pass


class ResearchCasebookTest(unittest.TestCase):
    def test_skill_defaults_to_html_and_externalizes_template(self) -> None:
        self.assertIn("預設交付只有 HTML", SKILL)
        self.assertIn("assets/research-casebook.html", SKILL)
        self.assertNotIn("<!doctype html>", SKILL.lower())

    def test_template_has_complete_reading_ladder(self) -> None:
        ids = ID.findall(TEMPLATE)
        for expected in (
            "summary",
            "background",
            "problem",
            "innovation",
            "technical",
            "code",
            "experiments",
            "limitations",
            "glossary",
        ):
            self.assertIn(expected, ids)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(set(ANCHOR.findall(TEMPLATE)).issubset(set(ids)))

    def test_only_approved_runtime_hosts_are_used(self) -> None:
        hosts = {urlparse(url).netloc for url in URL.findall(TEMPLATE)}
        self.assertEqual({"cdnjs.cloudflare.com", "cdn.jsdelivr.net"}, hosts)
        for library in ("mermaid", "highlight.js", "katex"):
            self.assertIn(library, TEMPLATE.lower())

    def test_theme_responsive_print_and_visual_contract(self) -> None:
        for marker in (
            'data-theme="light"',
            'id="theme-toggle"',
            "localStorage",
            "--paper-2:#fff8ee",
            'class="status-row"',
            'class="hero-grid"',
            ".badge.ok",
            ".badge.info",
            ".badge.warn",
            'class="section-card',
            "mermaid.initialize",
            "renderMathInElement",
            "hljs.highlightAll",
            "@media(max-width:720px)",
            "@media print",
            "pointer-events:none",
        ):
            self.assertIn(marker, TEMPLATE)

    def test_placeholders_are_named_and_sample_renders(self) -> None:
        names = PLACEHOLDER.findall(TEMPLATE)
        self.assertGreaterEqual(len(set(names)), 45)
        self.assertFalse(re.search(r"\{\{[^A-Z0-9_}]", TEMPLATE))
        rendered = PLACEHOLDER.sub("sample", TEMPLATE)
        self.assertNotRegex(rendered, r"\{\{[^}]+\}\}")
        Parser().feed(rendered)

    def test_output_policy_has_safe_collision_handling(self) -> None:
        self.assertIn("docs/papers/", SKILL)
        self.assertIn("不覆蓋", SKILL)
        self.assertIn("resolved", SKILL)

    def test_generated_sample_passes_reusable_validator(self) -> None:
        validator = load_validator()

        def value(match: re.Match[str]) -> str:
            return "https://example.com/source" if match.group(1).endswith("URL") else "sample"

        rendered = PLACEHOLDER.sub(value, TEMPLATE)
        self.assertEqual([], validator.validate_report(rendered))

    def test_validator_rejects_fourth_cdn(self) -> None:
        validator = load_validator()
        rendered = PLACEHOLDER.sub(
            lambda match: "https://example.com/source" if match.group(1).endswith("URL") else "sample",
            TEMPLATE,
        ).replace("</head>", '<script src="https://unpkg.com/example.js"></script></head>')

        issues = validator.validate_report(rendered)

        self.assertTrue(any("unapproved runtime resource" in issue for issue in issues))

    def test_validator_rejects_mismatched_tags(self) -> None:
        validator = load_validator()
        rendered = PLACEHOLDER.sub(
            lambda match: "https://example.com/source" if match.group(1).endswith("URL") else "sample",
            TEMPLATE,
        ).replace("</section>", "</div>", 1)

        issues = validator.validate_report(rendered)

        self.assertTrue(any("mismatched tag" in issue for issue in issues))


if __name__ == "__main__":
    unittest.main()
