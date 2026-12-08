#!/usr/bin/env python3
"""项目创建向导：本地 H5 页面收集预设（基础×变现组件组合）、套餐草稿、数据库与管理员设置。

由 new_project.collect_options 在交互终端调用；页面文件为同目录 wizard.html。
校验规则与终端问答保持一致（normalize_database / check_admin_email）。
"""
from __future__ import annotations

import http.server
import json
from pathlib import Path
import re
import threading
import unicodedata
import urllib.parse
import webbrowser

PAGE_PATH = Path(__file__).resolve().parent / 'wizard.html'

# 预设语法：唯一基础 free-open，叠加变现组件（可多选组合）；任一付费组件 ⇒ 含登录与支付。
BASES = ('free-open',)
COMPONENTS = ('ads', 'one-time', 'credits', 'subscription')
PAID_COMPONENTS = ('one-time', 'credits', 'subscription')
COMPONENT_INFO = {
    'ads': ('广告', '展示广告变现', '任何基础可叠加 · 04 广告披露段'),
    'one-time': ('一次性买断', '付一次解锁', '含登录与支付 · 04 T3'),
    'credits': ('加油包', '按积分付费', '含登录与支付 · 04 T3'),
    'subscription': ('订阅', '月付自动续订', '含登录与支付 · 04 T3'),
}
DRAFT_LABELS = {'one-time': '一次性价格（如 $9.99 解锁全部）',
                'credits': '积分包定价（如 $4.99 / 100 积分）',
                'subscription': '订阅价格（如 $9.9 / 月）'}
DATABASE_PROVIDERS = ('sqlite', 'postgres', 'mysql', 'turso')
# 固定端口：同一台机器不会并发创建两个项目；被占用时回退随机端口并提示。
WIZARD_PORT = 4319
WIZARD_TIMEOUT_SECONDS = None  # 页面打开期间无限等待；关闭/丢失浏览器时由用户回终端处理
# 向导收集的启动卡"项目信息"字段（原始表述层，写入启动卡对应行；枚举约束在页面，服务端只做清洗）。
SITE_TYPES = (('工具站', '在线工具/生成器，用户来完成任务（新词站主力形态）'),
              ('内容站', '文章/资讯/资源为主，靠内容获客'),
              ('展示站', '作品集/产品介绍/落地页，信息展示为主'))
MARKETS = ('英语·美国', '英语·全球', '中文·简体')
CARD_LIMITS = {'site_type': 20, 'market': 40, 'goal': 200, 'domain': 100,
               'budget': 100, 'assets': 400}
EXTRA_KEYWORD_LIMIT = 4
# 附件：调研/PRD 等已有资料，向导上传、提交后写入新项目 docs/ 供各阶段直接使用。
ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
ATTACHMENT_TOTAL_BYTES = 20 * 1024 * 1024
ATTACHMENT_MAX_COUNT = 10
ATTACHMENT_NAME_LIMIT = 80


def sanitize_attachment_name(name: str) -> str:
    """取 basename、去控制字符与路径分隔、限长保扩展名；无效抛错。"""
    clean = unicodedata.normalize('NFKC', Path(name.replace('\\', '/')).name).strip()
    clean = re.sub(r'[\r\n\0/\\]', '', clean).strip('. ')
    if not clean:
        raise ValueError('附件文件名无效。')
    if len(clean) > ATTACHMENT_NAME_LIMIT:
        stem, dot, ext = clean.rpartition('.')
        ext = ('.' + ext) if dot else ''
        clean = clean[:ATTACHMENT_NAME_LIMIT - len(ext)] + ext
    return clean


def store_attachment(uploads: dict, name: str, content: bytes) -> str:
    """校验大小与总量后暂存；重名自动加序号，返回实际存储名。"""
    if len(content) > ATTACHMENT_MAX_BYTES:
        raise ValueError(f'附件 {name} 超过单文件上限（≤{ATTACHMENT_MAX_BYTES // (1024 * 1024)}MB）。')
    if len(uploads) >= ATTACHMENT_MAX_COUNT:
        raise ValueError(f'附件最多 {ATTACHMENT_MAX_COUNT} 个。')
    if sum(len(value) for value in uploads.values()) + len(content) > ATTACHMENT_TOTAL_BYTES:
        raise ValueError(f'附件总量超过上限（≤{ATTACHMENT_TOTAL_BYTES // (1024 * 1024)}MB）。')
    clean = sanitize_attachment_name(name)
    stored, suffix = clean, 2
    while stored in uploads:
        stem, dot, ext = clean.rpartition('.')
        stored = f"{stem}-{suffix}{('.' + ext) if dot else ''}"
        suffix += 1
    uploads[stored] = content
    return stored


def normalize_preset(text: str | None) -> str | None:
    """'free-open+ads+credits' → 规范串（free-open 前缀可省）；空或 'undecided' → None；非法抛错。"""
    value = (text or '').strip()
    if not value or value == 'undecided':
        return None
    parts = [part.strip() for part in value.split('+') if part.strip()]
    if parts and parts[0] == BASES[0]:
        parts = parts[1:]
    components: list[str] = []
    for part in parts:
        if part not in COMPONENTS:
            raise ValueError(f'未知变现组件：{part}（可选 {"、".join(COMPONENTS)}）')
        if part not in components:
            components.append(part)
    return '+'.join(list(BASES) + [part for part in COMPONENTS if part in components])


def check_admin_email(email: str):
    if (any(unicodedata.category(character) == 'Cc' for character in email)
            or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email)):
        raise ValueError('管理员邮箱需为有效邮箱。')


def normalize_database(provider: str, database_url: str | None) -> str:
    if provider not in DATABASE_PROVIDERS:
        raise ValueError('数据库可选 sqlite、postgres、mysql、turso。')
    if provider != 'sqlite' and not database_url:
        raise ValueError('非 SQLite 数据库需要提供数据库连接串。')
    if provider == 'sqlite' and database_url not in (None, '', 'file:data/local.db'):
        raise ValueError('SQLite 初始化使用新项目的 file:data/local.db。')
    database_url = database_url or 'file:data/local.db'
    if any(character in database_url for character in '\r\n\0'):
        raise ValueError('数据库连接串不能包含换行或空字符。')
    return database_url


def wizard_scope(args) -> tuple[bool, bool, bool]:
    """哪些问题需要向导收集：命令行已给的不再问。"""
    return (args.preset is None, args.database is None, args.admin_email is None)


def build_wizard_page(args, keyword: str) -> str:
    ask_preset, ask_database, ask_admin = wizard_scope(args)
    config = {
        'keyword': keyword, 'askPreset': ask_preset, 'askDatabase': ask_database,
        'askAdmin': ask_admin,
        'components': [dict(id=key, label=value[0], desc=value[1], effect=value[2])
                       for key, value in COMPONENT_INFO.items()],
        'siteTypes': [dict(name=name, desc=desc) for name, desc in SITE_TYPES],
        'markets': list(MARKETS),
        'draftOrder': list(PAID_COMPONENTS), 'draftLabels': dict(DRAFT_LABELS),
    }
    return PAGE_PATH.read_text(encoding='utf-8').replace('__CONFIG__', json.dumps(config, ensure_ascii=False))


def validate_card_section(payload: dict) -> dict:
    """启动卡"项目信息"段：服务端清洗（去空白、拒换行、限长）；枚举约束在页面。"""
    section = payload.get('card') or {}
    if not isinstance(section, dict):
        raise ValueError('无效的项目信息。')
    card: dict = {}
    for field, limit in CARD_LIMITS.items():
        text = str(section.get(field) or '').strip()
        if any(character in text for character in '\r\n\0'):
            raise ValueError(f'项目信息 {field} 不能包含换行。')
        if len(text) > limit:
            raise ValueError(f'项目信息 {field} 过长（≤{limit} 字符）。')
        if text:
            card[field] = text
    extra = section.get('extra_keywords') or []
    if not isinstance(extra, list):
        raise ValueError('补充关键词需为列表。')
    keywords: list[str] = []
    for item in extra:
        text = str(item).strip()
        if not text:
            continue
        if any(character in text for character in '\r\n\0,'):
            raise ValueError('补充关键词不能包含逗号或换行。')
        if len(text) > 40:
            raise ValueError('补充关键词单个过长（≤40 字符）。')
        if text not in keywords:
            keywords.append(text)
    if len(keywords) > EXTRA_KEYWORD_LIMIT:
        raise ValueError(f'补充关键词最多 {EXTRA_KEYWORD_LIMIT} 个。')
    if keywords:
        card['extra_keywords'] = keywords
    return card


def validate_wizard_submission(payload, args) -> dict:
    """向导提交的服务端校验；命令行已给的项以命令行为准。"""
    if not isinstance(payload, dict):
        raise ValueError('无效的提交内容。')
    ask_preset, ask_database, ask_admin = wizard_scope(args)
    preset, plan_drafts = args.preset, {}
    if ask_preset:
        if payload.get('undecided'):
            if payload.get('monetization'):
                raise ValueError('"未定"不能与变现组件同时选择。')
            preset = None
        else:
            monetization = payload.get('monetization') or []
            if not isinstance(monetization, list):
                raise ValueError('无效的变现组件列表。')
            preset = normalize_preset('+'.join(list(BASES) + [str(item) for item in monetization]))
        drafts = payload.get('plan_drafts') or {}
        if not isinstance(drafts, dict):
            raise ValueError('无效的套餐草稿。')
        for key, value in drafts.items():
            if key not in COMPONENTS:
                raise ValueError(f'套餐草稿出现未知组件：{key}')
            text = str(value).strip()
            if text:
                plan_drafts[key] = text
        plan_drafts = {key: plan_drafts[key] for key in COMPONENTS if key in plan_drafts}
    provider, database_url = args.database, args.database_url
    if ask_database:
        provider = payload.get('provider') or 'sqlite'
        database_url = payload.get('database_url')
        if isinstance(database_url, str):
            database_url = database_url.strip()
    database_url = normalize_database(provider, database_url)
    admin_email, password = args.admin_email, None
    if ask_admin:
        admin_email = (payload.get('admin_email') or '').strip() or None
        password = payload.get('admin_password') or ''
        if admin_email:
            check_admin_email(admin_email)
            if any(character in password for character in '\r\n\0'):
                raise ValueError('管理员密码不能包含换行或空字符。')
            if not password:
                admin_email = None  # 与终端一致：密码留空即跳过管理员
    return {'preset': preset, 'plan_drafts': plan_drafts, 'card': validate_card_section(payload),
            'provider': provider, 'database_url': database_url,
            'admin_email': admin_email, 'admin_password': password if admin_email else None}


def submission_summary(submission: dict) -> str:
    preset = submission['preset'] or '未定'
    drafts = submission.get('plan_drafts') or {}
    draft_note = f'；套餐草稿 {len(drafts)} 项' if drafts else ''
    card = submission.get('card') or {}
    card_note = f'；项目信息 {len(card)} 项' if card else ''
    files = submission.get('attachments') or {}
    file_note = f'；附件 {len(files)} 份' if files else ''
    admin = '创建 ' + submission['admin_email'] if submission['admin_email'] else '跳过'
    return (f'预设：{preset}'
            f'{draft_note}{card_note}{file_note}；数据库：{submission["provider"]}；管理员：{admin}。')


def run_wizard(args, keyword: str) -> dict | None:
    """打开本地向导页收集设置；返回提交结果，浏览器打不开或超时返回 None（回退终端问答）。"""
    result: dict = {}
    uploads: dict[str, bytes] = {}
    submitted = threading.Event()

    class WizardHandler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *arguments):
            pass

        def _respond(self, status: int, document: dict):
            body = json.dumps(document, ensure_ascii=False).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path != '/':
                self.send_error(404)
                return
            body = build_wizard_page(args, keyword).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path == '/upload':
                self.handle_upload(parsed)
                return
            if parsed.path != '/submit':
                self.send_error(404)
                return
            try:
                length = int(self.headers.get('Content-Length') or 0)
                payload = json.loads(self.rfile.read(length).decode('utf-8'))
                result.update(validate_wizard_submission(payload, args))
                names = payload.get('attachments') or []
                if not isinstance(names, list):
                    raise ValueError('无效的附件列表。')
                missing = [name for name in names if name not in uploads]
                if missing:
                    raise ValueError('附件未上传或已失效：' + ', '.join(missing))
                result['attachments'] = {name: uploads[name] for name in names}
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as exc:
                self._respond(400, {'ok': False, 'error': str(exc)})
                return
            self._respond(200, {'ok': True, 'summary': submission_summary(result)})
            submitted.set()

        def handle_upload(self, parsed):
            name = (urllib.parse.parse_qs(parsed.query).get('name') or [''])[0]
            try:
                length = int(self.headers.get('Content-Length') or 0)
                if not name:
                    raise ValueError('缺少附件文件名。')
                if length > ATTACHMENT_MAX_BYTES:
                    raise ValueError(f'附件超过单文件上限（≤{ATTACHMENT_MAX_BYTES // (1024 * 1024)}MB）。')
                stored = store_attachment(uploads, name, self.rfile.read(length))
            except (ValueError, UnicodeDecodeError) as exc:
                self._respond(400, {'ok': False, 'error': str(exc)})
                return
            self._respond(200, {'ok': True, 'name': stored, 'size': len(uploads[stored])})

    server = http.server.ThreadingHTTPServer(('127.0.0.1', WIZARD_PORT), WizardHandler)
    serving = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': 0.2},
                               daemon=True)
    serving.start()
    try:
        url = f'http://127.0.0.1:{server.server_address[1]}'
        if not webbrowser.open(url):
            return None
        note = ('向导页面已打开：' + url) if WIZARD_TIMEOUT_SECONDS is None else \
               f'向导页面已打开：{url}（{WIZARD_TIMEOUT_SECONDS} 秒内未提交将回退终端问答）'
        print(note, flush=True)
        if not submitted.wait(WIZARD_TIMEOUT_SECONDS):
            return None
        return dict(result)
    finally:
        server.shutdown()
        server.server_close()
