#!/usr/bin/env python3
"""计算源码目录指纹，用于发布前核对候选版本一致性；不做任何状态变更。"""
from __future__ import annotations

import argparse
import hashlib
import os
import stat
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def source_files(source_roots: list[str]) -> list[Path]:
    """列出 Git 管理或未忽略的源码文件；不含密钥、依赖和被忽略的构建产物。"""
    result = subprocess.run(
        ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', *source_roots],
        cwd=ROOT, capture_output=True, text=True, check=True)
    files = {ROOT / name for name in result.stdout.split('\0') if name}
    return sorted(path for path in files if path.is_symlink() or path.is_file())


def fingerprint(source_roots: list[str]) -> str:
    digest = hashlib.sha256()
    for path in source_files(source_roots):
        digest.update(path.relative_to(ROOT).as_posix().encode('utf-8'))
        digest.update(b'\0')
        mode = path.lstat().st_mode
        if stat.S_ISLNK(mode):
            digest.update(b'link\0')
            digest.update(hashlib.sha256(os.fsencode(os.readlink(path))).digest())
        else:
            digest.update(b'executable\0' if mode & 0o111 else b'file\0')
            digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    fp = sub.add_parser('fp', help='计算源码指纹（默认覆盖 app/）')
    fp.add_argument('source_roots', nargs='*', default=['app'],
                    help='源码目录；默认 app/（可传项目账本登记的其他目录）')
    args = parser.parse_args()
    if args.command == 'fp':
        missing = [root for root in args.source_roots if not (ROOT / root).is_dir()]
        if missing:
            raise ValueError('源码目录不存在：' + ', '.join(missing))
        files = source_files(args.source_roots)
        if not files:
            raise ValueError('源码目录下没有 Git 管理或未忽略的文件；请检查 .gitignore 与源码目录。')
        print(fingerprint(args.source_roots))
        print(f'覆盖 {len(files)} 个文件：{", ".join(args.source_roots)}', file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        detail = getattr(exc, 'stderr', '') or str(exc)
        print(f'指纹计算失败：{detail}'.strip(), file=sys.stderr)
        sys.exit(1)
