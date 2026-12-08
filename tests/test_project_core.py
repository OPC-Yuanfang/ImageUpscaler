"""保留能力的回归：不调用下载、安装或真实账户。"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import new_project
import shipsolo

TEMPLATE_INDEX = (new_project.TEMPLATE / '.shipsolo/INDEX.md').read_text()


class ProjectCoreTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / '.shipsolo').mkdir()
        (self.root / 'app').mkdir()
        self.index = self.root / '.shipsolo/INDEX.md'
        self.index.write_text(TEMPLATE_INDEX)

    def test_blank_template_accepts_format_example(self):
        with patch.object(new_project, 'TEMPLATE', self.root):
            new_project.require_blank_template()

    def test_used_ledger_rejected_without_artifact_files(self):
        changes = [
            ('名称 / 做站词：待填写', '名称 / 做站词：旧项目'),
            ('一句话目标与用户问题：待填写', '一句话目标与用户问题：已有需求'),
            ('01 调研：未执行', '01 调研：docs/shipsolo/01-research/ai-resume/delivery.md；批准：同意'),
            ('01 调研：未执行', '01 调研：docs/shipsolo/01-research/ai-resume/research-report.md；结果：完成；确认：未请求'),
            ('01 调研：未执行', '01 调研：未执行；批准：同意'),
            ('01 调研：未执行', '01 调研：未执行；确认：按本轮授权继续'),
            ('01 调研：未执行', '01 调研：未执行；结果：完成'),
            ('01 调研：未执行', '01 调研：未执行；备注：等待开发修复'),
            ('01 调研：未执行', '01 调研：跳过；由用户需求直接交 02'),
            ('09 验收：未执行', '09 验收：未通过；关键路径未测'),
        ]
        for before, after in changes:
            with self.subTest(after=after):
                self.index.write_text(TEMPLATE_INDEX.replace(before, after))
                with patch.object(new_project, 'TEMPLATE', self.root):
                    with self.assertRaises(ValueError):
                        new_project.require_blank_template()

    def test_stage_documents_rejected_even_without_ledger_pointer(self):
        for relative, filename in (
            ('01-research/ai-resume', 'research-report.md'),
            ('02-product', 'prd.md'),
            ('06-design', 'design-spec.md'),
            ('0708-development', 'implementation-report.md'),
            ('09-qa', 'qa-report.md'),
            ('00-orchestrator', 'release-review.md'),
            ('01-research/ai-resume/revisions/narrow-scope', 'research-report.md'),
            ('01-research/legacy', 'delivery.md'),
        ):
            with self.subTest(layout=relative, filename=filename):
                stage = self.root / 'docs/shipsolo' / relative
                stage.mkdir(parents=True)
                artifact = stage / filename
                artifact.write_text('已有成果')
                with patch.object(new_project, 'TEMPLATE', self.root):
                    with self.assertRaises(ValueError):
                        new_project.require_blank_template()
                self.assertEqual(artifact.read_text(), '已有成果')
                artifact.unlink()
                with patch.object(new_project, 'TEMPLATE', self.root):
                    new_project.require_blank_template()

    def test_initialization_records_inputs_in_ledger(self):
        (self.root / 'package.json').write_text('{"name":"template"}')
        options = {'preset': 'free-open', 'plan_drafts': {},
                   'card': {'goal': '新需求', 'market': '中文', 'domain': 'example.com'}}
        new_project.initialize(self.root, '新项目', '原始背景', 'new-project', options, {})
        text = self.index.read_text()
        for value in ('新项目', '新需求', '中文', 'example.com', '原始背景'):
            self.assertIn(value, text)
        self.assertEqual(json.loads((self.root / 'package.json').read_text())['name'], 'new-project')
        with patch.object(new_project, 'TEMPLATE', self.root):
            with self.assertRaises(ValueError):
                new_project.require_blank_template()

    def test_preview_port_replaces_existing_flags_and_is_idempotent(self):
        package = self.root / 'app/package.json'
        package.write_text(json.dumps({'name': 'template', 'scripts': {
            'dev': 'vinext dev --port=3000 --strictPort',
            'start': 'vinext start -p 3000 --hostname 127.0.0.1',
            'build': 'vinext build', 'deploy': 'original deploy command'}}))
        new_project.configure_preview_port(self.root / 'app', 4312)
        first = package.read_text()
        new_project.configure_preview_port(self.root / 'app', 4312)
        self.assertEqual(first, package.read_text())
        scripts = json.loads(first)['scripts']
        self.assertEqual(scripts['dev'], 'vinext dev --strictPort --hostname 127.0.0.1 --port 4312')
        self.assertEqual(scripts['start'], 'vinext start --hostname 127.0.0.1 --port 4312')
        self.assertEqual(scripts['build'], 'vinext build')
        self.assertEqual(scripts['deploy'], 'original deploy command')

    def test_preview_port_rejects_invalid_values_and_unknown_scripts_without_writes(self):
        package = self.root / 'app/package.json'
        original = json.dumps({'scripts': {'dev': 'vinext dev', 'start': 'custom preview'}})
        package.write_text(original)
        for port in (0, 1023, 65536, True, '4311; echo unexpected', 4311):
            with self.subTest(port=port):
                with self.assertRaises(ValueError):
                    new_project.configure_preview_port(self.root / 'app', port)
                self.assertEqual(package.read_text(), original)

    def test_configured_preview_url_matches_scripts(self):
        app = self.root / 'app'
        (app / 'package.json').write_text(json.dumps({'name': 'template', 'scripts': {
            'dev': 'vinext dev', 'start': 'vinext start'}}))
        (app / '.env.example').write_text('NEXT_PUBLIC_APP_URL="http://localhost:3000"\n')
        (app / 'wrangler.example.jsonc').write_text('{"name":"template","database_name":"template"}')
        environment = new_project.configure_app(app, '示例', 'example', 'sqlite', 'file:data/local.db', 4313)
        self.assertEqual(environment['NEXT_PUBLIC_APP_URL'], 'http://localhost:4313')
        self.assertIn('NEXT_PUBLIC_APP_URL="http://localhost:4313"', (app / '.env.development').read_text())
        for command in json.loads((app / 'package.json').read_text())['scripts'].values():
            self.assertIn('--port 4313', command)
        self.assertEqual((app / '.env.development').stat().st_mode & 0o777, 0o600)

    def test_fingerprint_changes_and_restoration(self):
        subprocess.run(['git', 'init', '-q', str(self.root)], check=True)
        source = self.root / 'app/run.sh'
        source.write_text('original')
        source.chmod(0o644)
        with patch.object(shipsolo, 'ROOT', self.root):
            original = shipsolo.fingerprint(['app'])
            source.write_text('changed')
            self.assertNotEqual(original, shipsolo.fingerprint(['app']))
            source.write_text('original')
            self.assertEqual(original, shipsolo.fingerprint(['app']))
            source.chmod(0o755)
            self.assertNotEqual(original, shipsolo.fingerprint(['app']))
            source.chmod(0o644)
            self.assertEqual(original, shipsolo.fingerprint(['app']))
            source.rename(source.with_name('renamed.sh'))
            self.assertNotEqual(original, shipsolo.fingerprint(['app']))

    def test_fingerprint_hashes_link_target_without_reading_it(self):
        subprocess.run(['git', 'init', '-q', str(self.root)], check=True)
        link = self.root / 'app/link'
        outside = self.root / 'outside'
        outside.write_text('secret')
        link.symlink_to('../outside')
        with patch.object(shipsolo, 'ROOT', self.root):
            original = shipsolo.fingerprint(['app'])
            outside.write_text('different secret')
            self.assertEqual(original, shipsolo.fingerprint(['app']))
            link.unlink()
            link.symlink_to('../missing')
            self.assertNotEqual(original, shipsolo.fingerprint(['app']))
            link.unlink()
            link.write_text('../outside')
            self.assertNotEqual(original, shipsolo.fingerprint(['app']))


if __name__ == '__main__':
    unittest.main()
