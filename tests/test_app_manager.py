"""Automated contract, security, catalog, CSP, and syntax test suite for Rocko App Manager v1.3.0."""
from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import sys
import unittest

APP_ROOT = Path(__file__).resolve().parents[1]
CORE_SRC = Path("E:/AgentRocko/src")
if CORE_SRC.is_dir() and str(CORE_SRC) not in sys.path:
    sys.path.insert(0, str(CORE_SRC))

OFFICIAL_22_APPS = (
    # 12 existing official apps
    "rocko-app-manager",
    "rocko-code-ide",
    "rocko-daw",
    "rocko-3d-studio",
    "rocko-cad-studio",
    "rocko-game-studio",
    "rocko-motion-studio",
    "rocko-talking-studio",
    "rocko-lora-studio",
    "rocko-train-studio",
    "rocko-model-arena",
    "rocko-torrent",
    # 10 new official apps
    "rocko-image-studio",
    "rocko-video-studio",
    "rocko-deck-studio",
    "rocko-web-studio",
    "rocko-board-studio",
    "rocko-research-studio",
    "rocko-data-studio",
    "rocko-flow-studio",
    "rocko-command-center",
    "rocko-api-studio",
)

EXPECTED_CATEGORIES = (
    "All",
    "Creative & Media",
    "Knowledge & Docs",
    "Data & Research",
    "Dev & Ops",
    "AI & Training",
)


class AppManagerTests(unittest.TestCase):
    def test_manifest_contract_tier0_and_backwards_compat(self) -> None:
        from agent_rocko.rocko_apps_contracts import (
            MAX_MANIFEST_BYTES,
            MAX_TOOL_SCHEMA_BYTES,
            load_manifest_file,
            validate_tool_arguments,
        )

        manifest_path = APP_ROOT / "rocko-app.json"
        self.assertLess(manifest_path.stat().st_size, MAX_MANIFEST_BYTES)

        manifest = load_manifest_file(manifest_path, expected_app_id="rocko-app-manager")
        self.assertEqual(manifest.app_id, "rocko-app-manager")
        self.assertEqual(manifest.version, "1.3.0")
        self.assertEqual(manifest.tier, 0)
        self.assertEqual(manifest.uses_rocko_components, ())
        self.assertFalse(manifest.isolate_from_shared)
        self.assertIsNone(manifest.python)
        self.assertEqual(manifest.ui_entrypoint, "ui/index.html")
        self.assertEqual(manifest.permissions, ("data.read", "data.write"))

        # All 3 state.* tools remain 100% backwards-compatible
        tools = {t.name: t for t in manifest.tools}
        self.assertEqual(
            set(tools),
            {"get_workspace_state", "save_workspace_state", "reset_workspace_state"},
        )
        self.assertEqual(tools["get_workspace_state"].handler, "state.get")
        self.assertEqual(tools["save_workspace_state"].handler, "state.put")
        self.assertEqual(tools["reset_workspace_state"].handler, "state.delete")
        self.assertTrue(tools["get_workspace_state"].read_only)

        for tool in manifest.tools:
            in_bytes = len(json.dumps(tool.input_schema, separators=(",", ":")).encode("utf-8"))
            out_bytes = len(json.dumps(tool.output_schema, separators=(",", ":")).encode("utf-8"))
            self.assertLessEqual(in_bytes, MAX_TOOL_SCHEMA_BYTES)
            self.assertLessEqual(out_bytes, MAX_TOOL_SCHEMA_BYTES)

        # Validate representative save_workspace_state payload including official catalog bookmarks
        sample_state = {
            "pinned_apps": ["rocko-app-manager", "rocko-image-studio"],
            "bookmarks": [
                {
                    "repo": "aivrar/rocko-api-studio",
                    "kind": "rocko-app",
                    "note": "OpenAPI and HTTP workbench",
                },
                {
                    "repo": "aivrar/rocko-ops-efficiency-skills",
                    "kind": "rocko-app",
                    "note": "Official MIT operational efficiency skills pack",
                },
            ],
            "blueprints": [
                {
                    "app_id": "shot-checklist",
                    "name": "Shot Checklist",
                    "recipe": "blank-ui",
                    "tier": 0,
                }
            ],
            "workspace_note": "Testing 22-App Hub v1.3.0",
        }
        validate_tool_arguments(tools["save_workspace_state"].input_schema, sample_state)

    def test_distributable_files_have_zero_secrets(self) -> None:
        from agent_rocko.rocko_apps_contracts import (
            collect_distributable_files,
            scan_distributable_files_for_secrets,
        )

        files = collect_distributable_files(APP_ROOT)
        rel_paths = {rel for rel, _ in files}
        self.assertIn("rocko-app.json", rel_paths)
        self.assertIn("ui/index.html", rel_paths)
        self.assertIn("ui/app.js", rel_paths)
        self.assertIn("ui/styles.css", rel_paths)
        self.assertIn("docs/SKILL.md", rel_paths)

        findings = scan_distributable_files_for_secrets(files)
        self.assertEqual(findings, [], f"Secret scanner reported findings: {findings}")

    def test_all_22_official_apps_categories_and_skills_pack_in_catalog(self) -> None:
        app_js = (APP_ROOT / "ui" / "app.js").read_text(encoding="utf-8")
        index_html = (APP_ROOT / "ui" / "index.html").read_text(encoding="utf-8")
        readme_md = (APP_ROOT / "README.md").read_text(encoding="utf-8")
        skill_md = (APP_ROOT / "docs" / "SKILL.md").read_text(encoding="utf-8")

        self.assertEqual(len(set(OFFICIAL_22_APPS)), 22)
        for app_id in OFFICIAL_22_APPS:
            self.assertIn(f'id: "{app_id}"', app_js, f"Missing app_id in OFFICIAL_APPS: {app_id}")
            self.assertIn(f'repo: "aivrar/{app_id}"', app_js, f"Missing repo slug in OFFICIAL_APPS: aivrar/{app_id}")
            self.assertIn(app_id, readme_md, f"Missing {app_id} in README.md")
            self.assertIn(app_id, skill_md, f"Missing {app_id} in docs/SKILL.md")

        # Verify exact count of catalog entries equals 22
        id_matches = re.findall(r'id:\s*"(rocko-[a-z0-9-]+)"', app_js)
        self.assertEqual(len(id_matches), 22, f"Expected 22 catalog entries, found {len(id_matches)}")
        self.assertEqual(set(id_matches), set(OFFICIAL_22_APPS))

        for category in EXPECTED_CATEGORIES:
            self.assertIn(f'"{category}"', app_js, f"Missing category {category} in ui/app.js")

        # Official Operational Efficiency Skills Pack reference
        for doc_name, text in (
            ("ui/index.html", index_html),
            ("ui/app.js", app_js),
            ("README.md", readme_md),
            ("docs/SKILL.md", skill_md),
        ):
            self.assertIn("aivrar/rocko-ops-efficiency-skills", text, f"Missing skills pack ref in {doc_name}")

        # Verify Tool Side-Effect Matrix in docs/SKILL.md
        self.assertIn("Tool Side-Effect Matrix", skill_md)
        for tool_name in ("get_workspace_state", "save_workspace_state", "reset_workspace_state"):
            self.assertIn(f"`{tool_name}`", skill_md)

    def test_strict_csp_and_zero_inline_js_or_styles(self) -> None:
        index_html = (APP_ROOT / "ui" / "index.html").read_text(encoding="utf-8")
        app_js = (APP_ROOT / "ui" / "app.js").read_text(encoding="utf-8")
        styles_css = APP_ROOT / "ui" / "styles.css"

        self.assertTrue(styles_css.is_file(), "External ui/styles.css must exist")
        css = styles_css.read_text(encoding="utf-8")
        self.assertRegex(css, r"\.catalog-grid\s*\{[^}]*minmax\(min\(100%, 290px\), 1fr\)")
        self.assertRegex(css, r"#catalog-status-line[^{]*\{[^}]*overflow-wrap:\s*anywhere")
        self.assertIn('href="./styles.css"', index_html)
        self.assertIn('http-equiv="Content-Security-Policy"', index_html)
        self.assertIn("default-src 'none'", index_html)
        self.assertIn("script-src 'self'", index_html)
        self.assertIn("style-src 'self'", index_html)
        self.assertNotIn("unsafe-inline", index_html)
        self.assertNotIn("unsafe-eval", index_html)

        self.assertIsNone(re.search(r"<style\b", index_html, re.I), "Inline <style> block found in ui/index.html")
        self.assertIsNone(re.search(r"\bstyle\s*=", index_html, re.I), "Inline style= attribute found in ui/index.html")
        self.assertIsNone(re.search(r"\bon[a-z]+\s*=", index_html, re.I), "Inline on*= handler found in ui/index.html")
        self.assertIsNone(
            re.search(r"<script\b(?![^>]*\bsrc=)[^>]*>", index_html, re.I),
            "Inline <script> tag found in ui/index.html",
        )

        for forbidden in ("innerHTML", "outerHTML", "eval(", "new Function", ".style."):
            self.assertNotIn(forbidden, app_js, f"Forbidden pattern {forbidden!r} found in ui/app.js")

    def test_node_syntax_check_and_js_test_suite(self) -> None:
        for js_file in sorted((APP_ROOT / "ui").glob("*.js")):
            proc = subprocess.run(["node", "--check", str(js_file)], capture_output=True, encoding="utf-8")
            self.assertEqual(proc.returncode, 0, f"node --check failed for {js_file.name}: {proc.stderr}")

        mjs_test = APP_ROOT / "tests" / "app.test.mjs"
        self.assertTrue(mjs_test.is_file(), "Missing Node regression suite")
        proc = subprocess.run(["node", "--test", str(mjs_test)], capture_output=True, encoding="utf-8")
        self.assertEqual(proc.returncode, 0, f"node --test failed:\n{proc.stdout}\n{proc.stderr}")


if __name__ == "__main__":
    unittest.main()
