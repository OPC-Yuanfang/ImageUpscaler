"""Verify the fal.ai pricing client offline: auth, batching, parsing and error paths."""
import importlib.util
import io
import json
from pathlib import Path
import sys
import unittest
from unittest import mock
import urllib.error

SOURCE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('fal_pricing_helper', SOURCE / 'scripts/fal_pricing.py')
fal = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fal)


class FakeResponse:
    def __init__(self, document):
        self.document = document

    def read(self):
        return json.dumps(self.document).encode('utf-8')

    def __enter__(self):
        return self

    def __exit__(self, *exception):
        return False


def pricing_document(*endpoint_ids):
    return {'prices': [{'endpoint_id': identifier, 'unit_price': 0.025 * (index + 1),
                        'unit': 'image', 'currency': 'USD'}
                       for index, identifier in enumerate(endpoint_ids)],
            'next_cursor': None, 'has_more': False}


class FalPricingTests(unittest.TestCase):
    def setUp(self):
        self.stdout, self.stderr = io.StringIO(), io.StringIO()

    def run_main(self, *arguments):
        with mock.patch.object(fal.urllib.request, 'urlopen') as fetch, \
                mock.patch.object(fal.os, 'environ', {'FAL_KEY': 'test-key'}), \
                mock.patch('sys.stdout', self.stdout), mock.patch('sys.stderr', self.stderr):
            fetch.return_value = FakeResponse(pricing_document('fal-ai/flux/dev'))
            code = fal.main(list(arguments))
        return code, fetch

    def test_missing_key_is_a_clear_error(self):
        import tempfile
        with tempfile.TemporaryDirectory() as temporary:
            # ROOT 指向空目录，避免开发机根目录真实 .env 击穿隔离。
            with mock.patch.object(fal.os, 'environ', {}), \
                    mock.patch.object(fal, 'ROOT', Path(temporary)), \
                    mock.patch('sys.stdout', self.stdout), mock.patch('sys.stderr', self.stderr):
                code = fal.main(['fal-ai/flux/dev'])
        self.assertEqual(code, 1)
        self.assertIn('FAL_KEY', self.stderr.getvalue())

    def test_env_file_fallback_reads_quoted_key(self):
        import tempfile
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / '.env').write_text('# comment\nFAL_KEY="file-key"\nOTHER=1\n', encoding='utf-8')
            self.assertEqual(fal.load_key(root), 'file-key')
            self.assertEqual(fal.load_key(Path('/nonexistent')), '')

    def test_table_output_and_authorization_header(self):
        code, fetch = self.run_main('fal-ai/flux/dev')
        self.assertEqual(code, 0)
        request = fetch.call_args[0][0]
        self.assertEqual(request.headers.get('Authorization'), 'Key test-key')
        self.assertIn('endpoint_id', self.stdout.getvalue())
        self.assertIn('fal-ai/flux/dev', self.stdout.getvalue())
        self.assertIn('0.025', self.stdout.getvalue())

    def test_json_flag_outputs_parseable_prices(self):
        with mock.patch.object(fal.urllib.request, 'urlopen') as fetch, \
                mock.patch.object(fal.os, 'environ', {'FAL_KEY': 'k'}), \
                mock.patch('sys.stdout', self.stdout), mock.patch('sys.stderr', self.stderr):
            fetch.return_value = FakeResponse(pricing_document('fal-ai/flux/dev'))
            code = fal.main(['fal-ai/flux/dev', '--json'])
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(self.stdout.getvalue())[0]['endpoint_id'], 'fal-ai/flux/dev')

    def test_more_than_batch_limit_ids_are_split_into_batches(self):
        identifiers = [f'fal-ai/model-{index}' for index in range(5)]
        with mock.patch.object(fal, 'BATCH_LIMIT', 2), \
                mock.patch.object(fal.urllib.request, 'urlopen') as fetch, \
                mock.patch.object(fal.os, 'environ', {'FAL_KEY': 'k'}), \
                mock.patch('sys.stdout', self.stdout), mock.patch('sys.stderr', self.stderr):
            pages = [FakeResponse(pricing_document(*batch))
                     for batch in (identifiers[:2], identifiers[2:4], identifiers[4:])]
            fetch.side_effect = pages
            code = fal.main(identifiers)
        self.assertEqual(code, 0)
        self.assertEqual(fetch.call_count, 3)
        self.assertIn('fal-ai/model-4', self.stdout.getvalue())

    def test_http_error_reports_status_and_hint(self):
        error = urllib.error.HTTPError('url', 401, 'Unauthorized', {}, io.BytesIO(b'{"error": {}}'))
        with mock.patch.object(fal.urllib.request, 'urlopen', side_effect=error), \
                mock.patch.object(fal.os, 'environ', {'FAL_KEY': 'bad'}), \
                mock.patch('sys.stdout', self.stdout), mock.patch('sys.stderr', self.stderr):
            code = fal.main(['fal-ai/flux/dev'])
        self.assertEqual(code, 1)
        self.assertIn('401', self.stderr.getvalue())
        self.assertIn('FAL_KEY 无效或过期', self.stderr.getvalue())

    def test_missing_endpoint_id_is_reported_as_partial_failure(self):
        with mock.patch.object(fal.urllib.request, 'urlopen') as fetch, \
                mock.patch.object(fal.os, 'environ', {'FAL_KEY': 'k'}), \
                mock.patch('sys.stdout', self.stdout), mock.patch('sys.stderr', self.stderr):
            fetch.return_value = FakeResponse(pricing_document('fal-ai/flux/dev'))
            code = fal.main(['fal-ai/flux/dev', 'fal-ai/unknown/model'])
        self.assertEqual(code, 1)
        self.assertIn('fal-ai/flux/dev', self.stdout.getvalue())
        self.assertIn('未返回价格：fal-ai/unknown/model', self.stderr.getvalue())


if __name__ == '__main__':
    unittest.main()
