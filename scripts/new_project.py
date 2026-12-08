#!/usr/bin/env python3
"""创建 ShipSolo 项目，在 app/ 下载并初始化 shipany-vinext，不继承 Git 历史。"""
from __future__ import annotations

import argparse
import getpass
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unicodedata

import project_wizard as wizard

TEMPLATE = Path(__file__).resolve().parents[1]
APP_REPO = 'OPC-Yuanfang/shipany-vinext'
SKILL_INSTALL_COMMAND = ['npm', 'install', '--save-dev', '--save-exact', '--include=dev',
                         'ui-ux-pro-max-cli']
PROJECT_SKILL = Path('.agents/skills/ui-ux-pro-max')
SKIP_NAMES = {'.git', '.DS_Store', '__pycache__', '.cache', '.pytest_cache',
              '.mypy_cache', '.ruff_cache', 'node_modules', '.next', 'dist'}
PROFILE_FIELDS = ('operator_entity', 'operator_address', 'contact_email',
                  'payment_provider', 'ai_provider', 'design_preferences', 'env_status')


def load_profile():
    """Read the optional cross-project profile; a missing file is not an error."""
    path = Path.home() / '.shipsolo' / 'profile.json'
    if not path.is_file():
        return {}
    try:
        profile = json.loads(path.read_text(encoding='utf-8'))
    except json.JSONDecodeError as exc:
        raise ValueError(f'用户档案不是有效 JSON：{path}（{exc}）')
    if not isinstance(profile, dict):
        raise ValueError('用户档案必须是 JSON 对象。')
    values = {key: str(profile.get(key, '')).strip() for key in PROFILE_FIELDS}
    for key, value in values.items():
        if any(character in value for character in '\r\n\0'):
            raise ValueError(f'用户档案字段 {key} 不能包含换行或空字符。')
    return values


def load(root: Path, relative: str):
    return json.loads((root / relative).read_text(encoding='utf-8'))


def save(root: Path, relative: str, value):
    (root / relative).write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def skipped(path: Path) -> bool:
    return (path.name in SKIP_NAMES or path.suffix == '.pyc'
            or ((path.name == '.env' or path.name.startswith('.env.'))
                and path.name != '.env.example' and not path.name.endswith('.example'))
            or (path.parent == TEMPLATE / '.shipsolo' and path.name == 'private'))


def require_blank_template():
    """只允许从空白模板创建项目：账本无阶段指针、无运行痕迹、app/ 无业务代码。"""
    index = (TEMPLATE / '.shipsolo/INDEX.md').read_text(encoding='utf-8')
    # 只检查可填写区域，不把账本前言中的格式示例当成成果指针。
    _, info_marker, body = index.partition('## 项目信息\n')
    info, stage_marker, stages = body.partition('## 阶段记录\n')
    blank_values = {
        '待填写', '可空；发布前补齐', 'shipany-vinext（源码 app/）',
        '未定；由用户维护配置，各阶段引用、不推定',
        '未取得；生产发布前在此登记候选版本、目标环境、动作授权与回滚方案',
    }
    info_lines = [line for line in info.splitlines() if line.strip()]
    stage_lines = [line for line in stages.splitlines() if line.strip()]
    used = (not info_marker or not stage_marker or not info_lines or not stage_lines
            or any(not line.startswith('- ') or '：' not in line
                   or line.split('：', 1)[1] not in blank_values for line in info_lines)
            or any(not re.fullmatch(r'- [^：]+：未执行(?:；[^\n]*)?', line)
                   or re.search(r'docs/shipsolo/(?:[0-9]{2}|0708)-', line)
                   or re.search(r'(?:结果|确认|批准|授权|备注|成果)：', line)
                   for line in stage_lines))
    for folder in (TEMPLATE / 'docs/shipsolo').glob('*'):
        if not re.fullmatch(r'(?:[0-9]{2}|0708)-.+', folder.name):
            continue
        if folder.is_symlink():
            used = True
        for path in folder.rglob('*'):
            if path.is_symlink() or (path.is_file() and path.name != '.gitkeep'
                                     and not any(part in SKIP_NAMES for part in path.parts)
                                     and path.suffix != '.pyc'):
                used = True
    for path in (TEMPLATE / 'app').rglob('*'):
        if (path.is_file() and not skipped(path)
                and not any(part in SKIP_NAMES for part in path.parts)
                and path.relative_to(TEMPLATE / 'app').as_posix() not in {'README.md', '.gitkeep'}):
            used = True
    if used:
        raise ValueError('请从空白模板创建项目；当前目录已有项目输入、运行记录或应用代码。')


def project_names(keyword: str) -> tuple[str, str]:
    normalized = unicodedata.normalize('NFKC', keyword)
    folder = re.sub(r'[^\w]+', '-', normalized).strip('-_')[:80].rstrip('-_')
    fallback = 'project-' + hashlib.sha256(keyword.encode('utf-8')).hexdigest()[:10]
    folder = folder or fallback
    ascii_name = unicodedata.normalize('NFKD', normalized).encode('ascii', 'ignore').decode()
    project_id = re.sub(r'[^A-Za-z0-9]+', '-', ascii_name).strip('-')[:80].rstrip('-')
    if not normalized.isascii() or not project_id:
        project_id = fallback
    return folder, project_id


def copy_template(source: Path, destination: Path):
    for path in source.iterdir():
        if skipped(path):
            continue
        if path.is_symlink():
            raise ValueError(f'模板中存在符号链接，请先改成实际文件：{path.relative_to(TEMPLATE)}')
        target = destination / path.name
        if path.is_dir():
            target.mkdir()
            copy_template(path, target)
        elif path.is_file():
            shutil.copy2(path, target)


def write_attachments(destination: Path, attachments: dict) -> list[str]:
    """向导上传的附件写入项目 docs/（文件名再清洗一次防越界），返回相对路径列表。"""
    docs = destination / 'docs'
    docs.mkdir(exist_ok=True)
    written = []
    for name, content in attachments.items():
        clean = wizard.sanitize_attachment_name(name)
        (docs / clean).write_bytes(content)
        written.append(f'docs/{clean}')
    return written


def initialize(destination: Path, keyword: str, background: str | None, project_id: str,
               options: dict, profile: dict):
    preset, plan_drafts, info = options['preset'], options['plan_drafts'], options['card']
    sync_package_name(destination, project_id)
    index_path = destination / '.shipsolo/INDEX.md'
    text = index_path.read_text(encoding='utf-8')
    keywords = [keyword] + [extra for extra in (info.get('extra_keywords') or []) if extra]
    text = text.replace('- 名称 / 做站词：待填写',
                        f'- 名称 / 做站词：{keyword}（project_id: {project_id}）', 1)
    if info.get('goal'):
        text = text.replace('- 一句话目标与用户问题：待填写',
                            f"- 一句话目标与用户问题：{info['goal']}", 1)
    if info.get('market'):
        text = text.replace('- 目标市场 / 内容语言：待填写',
                            f"- 目标市场 / 内容语言：{info['market']}", 1)
    site_keywords = '；'.join(filter(None, (info.get('site_type'), '、'.join(keywords))))
    if site_keywords:
        text = text.replace('- 站点类型 / 种子关键词：待填写',
                            f'- 站点类型 / 种子关键词：{site_keywords}', 1)
    if info.get('domain'):
        text = text.replace('- 域名：可空；发布前补齐', f"- 域名：{info['domain']}", 1)
    if preset or plan_drafts:
        lines = [f'- 变现与套餐：预设 {preset}；价格与额度由用户维护配置，各阶段引用、不推定。']
        for key in wizard.COMPONENTS:
            if key in plan_drafts:
                parts = plan_drafts[key].splitlines()
                lines.append(f'  - {key} 套餐草稿：{parts[0]}' if parts else f'  - {key} 套餐草稿：')
                lines.extend(f'    {part}' for part in parts[1:])
        text = text.replace('- 变现与套餐：未定；由用户维护配置，各阶段引用、不推定',
                            '\n'.join(lines), 1)
    constraint_parts = [info.get('assets'), info.get('budget')]
    attachment_paths = write_attachments(destination, options.get('attachments') or {})
    if attachment_paths:
        constraint_parts.append('附件：' + '、'.join(attachment_paths))
    profile_summary = '；'.join(f'{key}={value}' for key, value in profile.items() if value)
    if profile_summary:
        constraint_parts.append('用户档案：' + profile_summary)
    constraints = '；'.join(part for part in constraint_parts if part)
    if constraints:
        text = text.replace('- 关键约束与已有资料：待填写',
                            f'- 关键约束与已有资料：{constraints}', 1)
    text = text.replace('- 模板 / 技术约束：shipany-vinext（源码 app/）',
                        '- 模板 / 技术约束：shipany-vinext（源码 app/），0708 在此基础上实现业务', 1)
    if background:
        text += '\n## 初始背景\n\n以下为用户提供的原始背景，待启动阶段核对与整理。\n\n' + background + '\n'
    index_path.write_text(text, encoding='utf-8')


def run_command(command: list[str], cwd: Path | None = None, *, env=None, label=None):
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True)
    if result.returncode:
        # 应用脚本可能在日志中打印连接串或密码，失败只展示步骤与退出码。
        raise ValueError(f'{label} 失败（退出码 {result.returncode}）。' if label
                         else result.stderr.strip() or result.stdout.strip() or '初始化命令执行失败。')
    return result


def preflight():
    for command in ('gh', 'npm', 'pnpm', 'git'):
        if not shutil.which(command):
            raise ValueError(f'未安装 {command}，请先配置后重试。')
    version = run_command(['pnpm', '--version'], label='pnpm 版本检查').stdout.strip()
    if not version.startswith('10.'):
        raise ValueError(f'pnpm 需要 10.x，当前为 {version}。')


def collect_options(args, keyword: str) -> dict:
    """收集预设、套餐草稿、数据库与管理员设置；交互终端默认本地向导页，失败或禁用时回退终端问答。"""
    interactive = sys.stdin.isatty()
    options = {'preset': args.preset, 'plan_drafts': {}, 'card': {}, 'attachments': {},
               'provider': args.database, 'database_url': args.database_url,
               'admin_email': args.admin_email, 'admin_password': None}
    try:
        wizard_collected = False
        # SHIPS_TEST_TOOL_LOG 是本仓库测试替身的标记：测试与 CI 环境永远走终端/参数路径。
        if interactive and any(wizard.wizard_scope(args)) \
                and not os.environ.get('SHIPS_TEST_TOOL_LOG') \
                and not os.environ.get('SHIPS_NO_WIZARD'):
            submission = wizard.run_wizard(args, keyword)
            if submission is not None:
                options.update(submission)
                wizard_collected = True
                print('向导提交：' + wizard.submission_summary(submission))
            else:
                print('向导未完成（超时或浏览器未打开），改用终端问答。')
        if options['provider'] is None:
            options['provider'] = (input('数据库 sqlite|postgres|mysql|turso [sqlite]: ').strip().lower()
                                   if interactive else '') or 'sqlite'
        if options['provider'] != 'sqlite' and not options['database_url'] and interactive:
            options['database_url'] = getpass.getpass(
                f'DATABASE_URL（{options["provider"]} 连接串，必填）: ').strip()
        options['database_url'] = wizard.normalize_database(options['provider'], options['database_url'])

        admin_email, password = options['admin_email'], options['admin_password']
        # 向导已收集过时，None 表示用户明确跳过，不再回到终端提问。
        if admin_email is None and interactive and not wizard_collected:
            admin_email = input('管理员邮箱（回车跳过）: ')
        admin_email = admin_email.strip() if isinstance(admin_email, str) else None
        admin_email = admin_email or None
        if admin_email and interactive and not password:
            password = getpass.getpass('管理员密码（回车跳过管理员创建）: ')
        if admin_email:
            wizard.check_admin_email(admin_email)
            if any(character in (password or '') for character in '\r\n\0'):
                raise ValueError('管理员密码不能包含换行或空字符。')
            if not password:
                print('管理员：已跳过创建。' if interactive
                      else '无交互终端，未输入管理员密码，已跳过管理员创建。')
                admin_email = None
        options['admin_email'] = admin_email
        options['admin_password'] = password if admin_email else None
    except EOFError:
        raise ValueError('输入已结束，未开始创建项目。') from None
    return options


def download_app(app: Path):
    print('下载 shipany-vinext 默认分支代码…', flush=True)
    with tempfile.TemporaryDirectory(prefix='shipsolo-app-archive-') as temporary:
        archive_path = Path(temporary) / 'app.tar.gz'
        with archive_path.open('wb') as output:
            result = subprocess.run(['gh', 'api', f'repos/{APP_REPO}/tarball'],
                                    stdout=output, stderr=subprocess.PIPE)
        if result.returncode:
            raise ValueError('应用代码下载失败，请检查 gh 登录、仓库权限和网络。')
        (app / 'README.md').unlink(missing_ok=True)
        with tarfile.open(archive_path, 'r:gz') as archive:
            prefix = None
            for member in archive.getmembers():
                path = PurePosixPath(member.name)
                if path.is_absolute() or '..' in path.parts:
                    raise ValueError('应用归档包含越界路径。')
                if not path.parts:
                    continue
                prefix = prefix or path.parts[0]
                if path.parts[0] != prefix:
                    raise ValueError('应用归档没有统一的顶层目录。')
                relative = PurePosixPath(*path.parts[1:])
                if '.git' in relative.parts:
                    continue
                if not member.isdir() and not member.isfile():
                    raise ValueError('应用归档包含不支持的链接或特殊文件。')
                if not relative.parts:
                    if not member.isdir():
                        raise ValueError('应用归档的顶层必须是目录。')
                    continue
                target = app.joinpath(*relative.parts)
                if not target.resolve().is_relative_to(app.resolve()):
                    raise ValueError('应用归档包含越界路径。')
                if member.isdir():
                    target.mkdir(parents=True, exist_ok=True)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with archive.extractfile(member) as source, target.open('wb') as output:
                        shutil.copyfileobj(source, output)
                    target.chmod(member.mode & 0o777)
    for required in ('package.json', '.env.example', 'wrangler.example.jsonc'):
        if not (app / required).is_file():
            raise ValueError(f'应用归档缺少必要文件：{required}')


def write_private(path: Path, text: str):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, 'w', encoding='utf-8') as output:
        os.fchmod(output.fileno(), 0o600)
        output.write(text)


def sync_package_name(root: Path, name: str):
    package = load(root, 'package.json')
    package['name'] = name
    save(root, 'package.json', package)
    if (root / 'package-lock.json').is_file():
        lock = load(root, 'package-lock.json')
        lock['name'] = name
        if '' in lock.get('packages', {}):
            lock['packages']['']['name'] = name
        save(root, 'package-lock.json', lock)


def configure_preview_port(app: Path, port: int):
    """显式指定本地端口时同步真实脚本，不创建第二份启动配置。"""
    if type(port) is not int or not 1024 <= port <= 65535:
        raise ValueError('本地预览端口需为 1024–65535 的整数。')
    package = load(app, 'package.json')
    scripts = package.get('scripts', {})
    for mode in ('dev', 'start'):
        command = shlex.split(scripts.get(mode, ''))
        if command[:2] != ['vinext', mode] or any(token in ('&&', '||', ';', '|') for token in command):
            raise ValueError(f'app/package.json 的 {mode} 不是可识别的 vinext 命令，请核对实际模板。')
        cleaned, index = command[:2], 2
        while index < len(command):
            token = command[index]
            if token in ('--port', '-p'):
                if index + 1 == len(command):
                    raise ValueError(f'{mode} 缺少端口值。')
                index += 2
                continue
            if token.startswith('--port='):
                index += 1
                continue
            cleaned.append(token)
            index += 1
        if not any(token == '--hostname' or token.startswith('--hostname=') for token in cleaned):
            cleaned += ['--hostname', '127.0.0.1']
        scripts[mode] = shlex.join(cleaned + ['--port', str(port)])
    save(app, 'package.json', package)


def configure_app(app: Path, name: str, project_id: str, provider: str, database_url: str,
                  dev_port: int | None = None):
    if dev_port is not None:
        configure_preview_port(app, dev_port)
    sync_package_name(app, project_id)
    values = {
        'NEXT_PUBLIC_APP_NAME': name,
        'NEXT_PUBLIC_APP_URL': f'http://localhost:{dev_port or 3000}',
        'DATABASE_PROVIDER': provider,
        'DATABASE_URL': database_url,
        'DATABASE_AUTH_TOKEN': os.environ.get('SHIPSOLO_DATABASE_AUTH_TOKEN', '') if provider == 'turso' else '',
        'AUTH_SECRET': secrets.token_urlsafe(32),
    }
    text = (app / '.env.example').read_text(encoding='utf-8')
    for key, value in values.items():
        if any(character in value for character in '\r\n\0'):
            raise ValueError(f'{key} 不能包含换行或空字符。')
        replacement = key + '=' + json.dumps(value, ensure_ascii=False)
        pattern = re.compile(r'^(?:#\s*)?' + key + r'=.*$', re.MULTILINE)
        text, count = pattern.subn(lambda match: replacement, text)
        if not count:
            text += '\n' + replacement + '\n'
    write_private(app / '.env.development', text)

    wrangler = (app / 'wrangler.example.jsonc').read_text(encoding='utf-8')
    for key in ('name', 'database_name'):
        pattern = re.compile(r'("' + key + r'"\s*:\s*)"[^"\n]*"')
        # Wrangler 的 Worker 名称校验要求小写，D1 名称保留项目标识大小写。
        resource_name = project_id.lower() if key == 'name' else project_id
        wrangler, count = pattern.subn(lambda match: match[1] + json.dumps(resource_name), wrangler)
        if not count:
            raise ValueError(f'Wrangler 示例缺少 {key}，无法同步项目名。')
    (app / 'wrangler.jsonc').write_text(wrangler, encoding='utf-8')

    # 根与应用的忽略规则均需保留示例文件；真实运行配置仍被忽略。
    for path in (app.parent / '.gitignore', app / '.gitignore'):
        text = path.read_text(encoding='utf-8') if path.exists() else ''
        additions = [line for line in ('!.env.example', '!.env.*.example') if line not in text.splitlines()]
        if additions:
            path.write_text(text.rstrip() + '\n' + '\n'.join(additions) + '\n', encoding='utf-8')

    rule = ('# 项目执行范围\n\n本目录为主项目的 app/。应用构建、数据库与编码规则按下文执行；'
            '分支、远端、发布和阶段审核以根目录 ../AGENTS.md 为准，整个项目只使用根目录的 Git 仓库。\n\n')
    for filename in ('AGENTS.md', 'CLAUDE.md'):
        path = app / filename
        if path.exists():
            path.write_text(rule + path.read_text(encoding='utf-8'), encoding='utf-8')

    environment = {key: value for key, value in git_environment().items()
                   if not key.startswith(('DATABASE_', 'DB_'))}
    environment.pop('AUTH_URL', None)
    environment.update(values, NODE_ENV='development', ENV_FILE=str(app / '.env.development'), HUSKY='0')
    return environment


def install_project_skill(destination: Path):
    environment = git_environment()
    environment.update(NODE_ENV='development', HUSKY='0')
    try:
        print('安装项目根目录的 UI/UX Pro Max CLI…', flush=True)
        run_command(SKILL_INSTALL_COMMAND, cwd=destination, env=environment,
                    label='UI/UX Pro Max CLI 安装')
        print('初始化项目级 ui-ux-pro-max Skill（Codex）…', flush=True)
        executable = destination / 'node_modules/.bin/uipro'
        run_command([str(executable), 'init', '--ai', 'codex'], cwd=destination,
                    env=environment, label='ui-ux-pro-max Skill 初始化')
        for relative in ('SKILL.md', 'scripts/search.py'):
            if not (destination / PROJECT_SKILL / relative).is_file():
                raise ValueError(f'ui-ux-pro-max Skill 初始化缺少 {PROJECT_SKILL / relative}。')
    except (OSError, ValueError):
        recovery_command = './node_modules/.bin/uipro init --ai codex'
        if ((destination / PROJECT_SKILL / 'SKILL.md').is_file()
                and not (destination / PROJECT_SKILL / 'scripts/search.py').is_file()):
            recovery_command += ' --force'
            print('已有技能入口但缺少搜索脚本，重试需加 --force；'
                  '这会重新生成该 CLI 提供的技能文件。', file=sys.stderr)
        print('可在保留的新项目根目录重试技能安装：\n'
              f'cd {shlex.quote(str(destination))}\n'
              f'{shlex.join(SKILL_INSTALL_COMMAND)}\n'
              f'{recovery_command}\n'
              '技能恢复后，按 README 继续尚未完成的应用与 Git 初始化。', file=sys.stderr)
        raise


def install_app(destination: Path, environment: dict, admin_email: str | None,
                admin_password: str | None):
    app = destination / 'app'
    print('安装 app/ 依赖（HUSKY=0）…', flush=True)
    run_command(['pnpm', 'install'], cwd=app, env=environment, label='pnpm install')
    print('初始化应用数据库…', flush=True)
    run_command(['pnpm', 'db:push'], cwd=app, env=environment, label='pnpm db:push')
    if admin_email and admin_password:
        # 保留手填密码中第一个等号后的完整内容。
        script = app / 'scripts/init-rbac.ts'
        if script.is_file():
            original = script.read_text(encoding='utf-8')
            updated = re.sub(r"adminEmailArg\.split\(\s*(['\"])=\1\s*\)\s*\[1\]",
                             "adminEmailArg.slice('--admin-email='.length)", original)
            updated = re.sub(r"adminPasswordArg\?\.split\(\s*(['\"])=\1\s*\)\s*\[1\]",
                             "adminPasswordArg?.slice('--admin-password='.length)", updated)
            if updated != original:
                script.write_text(updated, encoding='utf-8')
        private = destination / '.shipsolo/private'
        private.mkdir(mode=0o700)
        credential_path = private / 'initial-admin.json'
        credentials = {'email': admin_email, 'password': admin_password, 'status': 'pending'}
        write_private(credential_path, json.dumps(credentials, ensure_ascii=False, indent=2) + '\n')
        result = run_command(['pnpm', 'exec', 'tsx', 'scripts/init-rbac.ts',
                              '--admin-email=' + admin_email, '--admin-password=' + admin_password],
                             cwd=app, env=environment, label='管理员初始化')
        # 上游脚本在出错时也可能 exit(0)，同时确认角色赋予与完整结束标记。
        markers = (f'Done: {admin_email} is now super_admin', f'Already super_admin: {admin_email}')
        if 'RBAC initialization complete.' not in result.stdout or not any(marker in result.stdout for marker in markers):
            raise ValueError('管理员初始化未确认成功，请在 app/ 检查并重试；初始凭据已保存在本机私有目录。')
        if f'Created: {admin_email}' in result.stdout:
            credentials['status'] = 'created'
        else:
            credentials = {'email': admin_email, 'status': 'existing_user',
                           'note': '管理员权限已确认；沿用现有账户密码，本次未修改密码。'}
        write_private(credential_path, json.dumps(credentials, ensure_ascii=False, indent=2) + '\n')


def git_environment():
    environment = os.environ.copy()
    for key in ('GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE',
                'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'):
        environment.pop(key, None)
    return environment


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('keyword', help='做站词，同时作为项目名称')
    parser.add_argument('--background', help='可选背景，按原文保存')
    parser.add_argument('--output', type=Path, help='指定新项目目录；默认在模板同级按做站词命名')
    parser.add_argument('--dev-port', type=int, help='本地开发与预览端口（1024–65535）；并行项目分别指定')
    parser.add_argument('--database', choices=('sqlite', 'postgres', 'mysql', 'turso'),
                        help='应用数据库；未提供时在终端询问，回车默认本地 SQLite')
    parser.add_argument('--database-url', help='非 SQLite 数据库的连接串')
    parser.add_argument('--admin-email', help='可选管理员邮箱；密码在终端隐藏输入，留空跳过创建')
    parser.add_argument('--preset', metavar='free-open[+组件…]',
                        help='项目预设：free-open 基础上可组合 ads / one-time / credits / '
                             'subscription 变现组件（如 free-open+credits）；00 启动时亦可确认或变更')
    args = parser.parse_args()
    if args.dev_port is not None and not 1024 <= args.dev_port <= 65535:
        parser.error('--dev-port 需为 1024–65535 的整数。')
    keyword = args.keyword.strip()
    if not keyword or any(unicodedata.category(c) == 'Cc' for c in keyword):
        raise ValueError('做站词不能为空或包含换行、控制字符。')
    if args.preset:
        args.preset = wizard.normalize_preset(args.preset)
    profile = load_profile()
    background = args.background
    background = background if background and background.strip() else None
    folder, project_id = project_names(keyword)
    destination = (args.output.expanduser() if args.output else TEMPLATE.parent / folder).absolute()
    if destination.exists() or destination.is_symlink():
        raise ValueError(f'目标已存在，不会覆盖：{destination}')
    destination = destination.resolve()
    if destination == TEMPLATE or destination.is_relative_to(TEMPLATE):
        raise ValueError('新项目必须放在模板目录之外。')
    if not destination.parent.is_dir():
        raise ValueError(f'目标的父目录不存在：{destination.parent}')
    require_blank_template()
    preflight()
    options = collect_options(args, keyword)

    destination.mkdir()
    keep_project = False
    try:
        copy_template(TEMPLATE, destination)
        app = destination / 'app'
        download_app(app)
        environment = configure_app(app, keyword, project_id,
                                     options['provider'], options['database_url'], args.dev_port)
        initialize(destination, keyword, background, project_id, options, profile)
        keep_project = True
        install_project_skill(destination)
        install_app(destination, environment, options['admin_email'], options['admin_password'])
        with (destination / '.shipsolo/INDEX.md').open('a', encoding='utf-8') as output:
            output.write('\n## 环境备注\n\n'
                         '- 项目级 ui-ux-pro-max 已安装（.agents/skills/ui-ux-pro-max/）。\n'
                         '- shipany-vinext 代码位于 app/，依赖与开发数据库已初始化；'
                         '业务设计、开发与审核按账本阶段推进。\n')
        print('初始化主项目 Git 仓库…', flush=True)
        run_command(['git', 'init', '-b', 'main'], cwd=destination, env=git_environment(), label='Git 初始化')
    except BaseException:
        if keep_project:
            print(f'项目初始化未完成，已保留项目：{destination}\n请检查失败步骤后继续。', file=sys.stderr)
        else:
            shutil.rmtree(destination)
        raise
    print(f'项目已创建：{destination}')
    print(f'做站词：{keyword}；项目标识：{project_id}')
    print('Git：已初始化全新 main 仓库，无提交与远端。')
    print('设计 Skill：.agents/skills/ui-ux-pro-max/（项目级）。')
    print(f'应用：{app}；数据库：{options["provider"]}，已初始化。')
    print('管理员凭据：.shipsolo/private/initial-admin.json（仅本机保存）。'
          if options['admin_email'] else '管理员：未创建。')
    print(f'启动开发：cd {shlex.quote(str(app))} && pnpm dev')
    print('在 Codex 打开新目录，发送：读取项目规则与 .shipsolo/INDEX.md，从 00 启动开始。')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, tarfile.TarError) as exc:
        print(f'创建失败：{exc}', file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print('已取消项目创建。', file=sys.stderr)
        sys.exit(130)
