#!/usr/bin/env python3
"""查询 fal.ai 模型定价（GET https://api.fal.ai/v1/models/pricing）。

API Key 优先读环境变量 FAL_KEY，未设置时回退项目根目录 .env 中的 FAL_KEY。
用法：
  python3 scripts/fal_pricing.py fal-ai/flux/dev [更多 endpoint_id ...]
  python3 scripts/fal_pricing.py fal-ai/flux/dev --json
文档：https://fal.ai/docs/platform-apis/v1/models/pricing；全站索引 https://fal.ai/llms.txt
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
API_URL = 'https://api.fal.ai/v1/models/pricing'
KEY_NAME = 'FAL_KEY'
BATCH_LIMIT = 50  # API 单次最多接受 50 个 endpoint_id


def load_key(root: Path) -> str:
    """FAL_KEY 环境变量优先，其次根目录 .env 中的同名条目；密钥不回显。"""
    key = os.environ.get(KEY_NAME, '').strip()
    if key:
        return key
    env_file = root / '.env'
    if env_file.is_file():
        for line in env_file.read_text(encoding='utf-8').splitlines():
            line = line.strip()
            if line.startswith('#') or '=' not in line:
                continue
            name, value = line.split('=', 1)
            if name.strip() == KEY_NAME:
                value = value.strip().strip('"').strip("'")
                if value:
                    return value
    return ''


def fetch_prices(key: str, endpoint_ids: list[str]) -> list[dict]:
    """按 API 上限分批查询，合并 prices；不做自动翻页，has_more 时提示。"""
    prices: list[dict] = []
    for start in range(0, len(endpoint_ids), BATCH_LIMIT):
        batch = endpoint_ids[start:start + BATCH_LIMIT]
        query = urllib.parse.urlencode({'endpoint_id': ','.join(batch)})
        request = urllib.request.Request(
            f'{API_URL}?{query}', headers={'Authorization': f'Key {key}'})
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                document = json.loads(response.read().decode('utf-8'))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode('utf-8', 'replace').strip()[:500]
            hint = {401: 'FAL_KEY 无效或过期', 429: '请求过于频繁，稍后重试',
                    404: 'endpoint_id 不存在'}.get(exc.code, '')
            raise ValueError(f'fal.ai 返回 HTTP {exc.code}{"：" + hint if hint else ""}\n{detail}') from None
        except urllib.error.URLError as exc:
            raise ValueError(f'无法访问 fal.ai：{exc.reason}') from None
        batch_prices = document.get('prices')
        if not isinstance(batch_prices, list):
            raise ValueError('fal.ai 响应缺少 prices 数组，接口可能已变化。')
        prices.extend(batch_prices)
        if document.get('has_more'):
            print('提示：响应标记 has_more=true，仍有未返回的价格条目，请缩小 endpoint_id 范围。',
                  file=sys.stderr)
    return prices


def format_table(prices: list[dict]) -> str:
    rows = [(str(item.get('endpoint_id', '')), str(item.get('unit_price', '')),
             str(item.get('unit', '')), str(item.get('currency', ''))) for item in prices]
    widths = [max(len(header), *(len(row[column]) for row in rows)) if rows else len(header)
              for column, header in enumerate(('endpoint_id', 'unit_price', 'unit', 'currency'))]
    lines = ['  '.join(header.ljust(widths[column]) for column, header in
                       enumerate(('endpoint_id', 'unit_price', 'unit', 'currency')))]
    lines += ['  '.join(field.ljust(widths[column]) for column, field in enumerate(row))
              for row in rows]
    return '\n'.join(lines)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('endpoint_ids', nargs='+', help='fal.ai endpoint id，如 fal-ai/flux/dev')
    parser.add_argument('--json', action='store_true', help='输出 JSON（供程序消费）')
    args = parser.parse_args(argv)

    key = load_key(ROOT)
    if not key:
        print(f'未配置 {KEY_NAME}：请设置环境变量，或在项目根目录 .env 写入 {KEY_NAME}=...（.env 已被 Git 忽略）。',
              file=sys.stderr)
        return 1

    endpoint_ids = list(dict.fromkeys(identifier.strip() for identifier in args.endpoint_ids if identifier.strip()))
    if not endpoint_ids:
        print('请提供至少一个 endpoint_id。', file=sys.stderr)
        return 1

    try:
        prices = fetch_prices(key, endpoint_ids)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(prices, ensure_ascii=False, indent=2))
    else:
        print(format_table(prices))

    returned = {item.get('endpoint_id') for item in prices}
    missing = [identifier for identifier in endpoint_ids if identifier not in returned]
    if missing:
        print('未返回价格：' + ', '.join(missing), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
