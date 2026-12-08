"""Record variable NAMES and integration locations, never environment values."""
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / 'infra/saudi/local-inventory.json'
variables = {}
for base in [ROOT / 'src', ROOT / 'supabase/functions']:
    for path in sorted(base.rglob('*')):
        if path.is_file() and path.suffix in {'.ts', '.tsx', '.js', '.mjs'}:
            content = path.read_text(encoding='utf-8')
            found = set(re.findall(r'process\.env\.([A-Z][A-Z0-9_]*)', content))
            found.update(re.findall(r'Deno\.env\.get\([\'"]([^\'"]+)[\'"]\)', content))
            for name in sorted(found):
                variables.setdefault(name, []).append(path.relative_to(ROOT).as_posix())
env_files = {}
for path in ROOT.glob('.env*'):
    if path.is_file():
        env_files[path.name] = sorted(set(re.findall(r'^\s*([A-Za-z_][A-Za-z0-9_]*)=', path.read_text(encoding='utf-8'), re.M)))
workflows = []
for path in sorted((ROOT / '.github/workflows').glob('*.yml')):
    text = path.read_text(encoding='utf-8')
    workflows.append({'file': path.relative_to(ROOT).as_posix(),
                      'schedulesUtc': re.findall(r'cron:\s*[\'"]([^\'"]+)[\'"]', text),
                      'secretNames': sorted(set(re.findall(r'secrets\.([A-Za-z0-9_]+)', text)))})
edge_comparison = []
for path in sorted((ROOT / 'infra/saudi/.local/deployed-functions').rglob('*.ts')):
    relative = path.relative_to(ROOT / 'infra/saudi/.local/deployed-functions')
    local = ROOT / 'supabase/functions' / relative
    content = path.read_text(encoding='utf-8')
    edge_comparison.append({'file': relative.as_posix(), 'deployedSha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                            'localPresent': local.is_file(),
                            'localMatches': local.is_file() and local.read_text(encoding='utf-8').strip() == content.strip(),
                            'environmentNames': sorted(set(re.findall(r'Deno\.env\.get\([\'"]([^\'"]+)[\'"]\)', content)))})
report = {'environmentNamesAndLocations': variables, 'envFileVariableNamesOnly': env_files,
          'workflows': workflows, 'deployedEdgeComparison': edge_comparison,
          'notes': ['No values, user rows, token contents, cron commands or vault values included.',
                    'Source snapshots are ignored under .local; review deployed code before preparing target functions.']}
OUTPUT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f'Collected {len(variables)} environment variable names, {len(workflows)} workflows, {len(edge_comparison)} deployed source files; no values exported.')
