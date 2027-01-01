from __future__ import annotations

import argparse
import re
import subprocess
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = ('AGENTS.md', 'README.md', 'CHANGELOG.md', 'docs/PROGRESS.md')


def git(*args: str) -> str:
    return subprocess.check_output(['git', *args], cwd=ROOT).decode('utf-8')


def check_links(path: Path, body: str) -> list[str]:
    errors = []
    for match in re.finditer(r'\]\(([^)\s]+)\)', body):
        url = urlsplit(match.group(1))
        if url.scheme or url.netloc or not url.path:
            continue
        target = (path.parent / unquote(url.path)).resolve()
        if not target.is_relative_to(ROOT) or not target.exists():
            errors.append(f'{path.relative_to(ROOT)}: broken link {url.path}')
    return errors


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--check-commit', action='store_true')
    args = parser.parse_args()
    files = set(git('ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0'))
    errors = [f'missing {name}' for name in REQUIRED if name not in files]
    if not any(re.fullmatch(r'docs/adr/\d{4}-.+\.md', name) for name in files):
        errors.append('missing ADR')
    for name in sorted(files):
        if not name:
            continue
        path = ROOT / name
        if path.name in {'.env', 'key.properties', 'local.properties'} or path.suffix in {
            '.p12', '.mobileprovision', '.keystore', '.jks', '.p8', '.key', '.pfx'
        }:
            errors.append(f'private material: {name}')
        if path.suffix.lower() == '.md' and (name.startswith('docs/') or '/' not in name):
            if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
                errors.append(f'unexpected link: {name}')
                continue
            errors.extend(check_links(path, path.read_text(encoding='utf-8')))
    if args.check_commit:
        changes = git('diff', '--name-only', 'HEAD^', 'HEAD').splitlines()
        if changes and 'CHANGELOG.md' not in changes:
            errors.append('update CHANGELOG.md with this change')
    if errors:
        raise SystemExit('\n'.join(errors))
    print('Repository checks passed')


if __name__ == '__main__':
    main()
