"""Validate Compose without starting a container or touching a remote server."""
import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def validate(compose):
    target = ROOT / '.local/supabase'
    if not (target / '.keys-generated').is_file():
        raise SystemExit('Target keys not generated; do not start the stack')
    command = [compose, '--project-directory', str(target), '--env-file', str(target / '.env')]
    for file in ['docker-compose.yml', 'docker-compose.pg17.yml', 'docker-compose.staging.yml']:
        command += ['-f', str(target / file)]
    result = subprocess.run([*command, 'config', '--format', 'json'], capture_output=True, text=True)
    if result.returncode:
        (ROOT / '.local/compose-validation-error.log').write_text(result.stderr, encoding='utf-8')
        raise SystemExit('Compose validation failed; details in ignored .local/compose-validation-error.log')
    cfg = json.loads(result.stdout)
    assert 'functions' not in cfg['services'], 'Edge functions must not start by default'
    result = subprocess.run([*command, '--profile', '*', 'config', '--format', 'json'], capture_output=True, text=True)
    if result.returncode:
        raise SystemExit('Could not inspect optional profiles')
    cfg = json.loads(result.stdout)
    assert cfg['networks']['default']['internal'] is True, 'Target must have no outbound network'
    services = cfg['services']
    assert 'cron.launch_active_jobs=off' in services['db']['command']
    assert services['db']['image'] == json.loads((ROOT / 'supabase.lock.json').read_text())['postgresImage']
    assert services['supavisor'].get('ports', []) == [], 'Postgres pooler must not be published'
    assert 'edge-disabled' in services['functions']['profiles']
    assert services['functions']['environment']['VERIFY_JWT'] == 'true'
    assert services['auth']['environment']['GOTRUE_SMTP_HOST'] == 'mailpit'
    assert services['auth']['environment']['GOTRUE_SMTP_USER'] == ''
    for name, service in services.items():
        for port in service.get('ports', []):
            assert port.get('host_ip') == '127.0.0.1', f'Public host binding found on {name}'
        assert ':latest' not in service.get('image', ''), f'Unpinned image on {name}'
    names = [s['container_name'] for s in services.values() if 'container_name' in s]
    assert all(n.startswith('nukhba-staging-') for n in names), 'Container name collision risk'
    env = (target / '.env').read_text()
    for bad in ['your-super-secret', 'this_password_is_insecure', 'your-32-character-encryption-key', 'your-encryption-key']:
        assert bad not in env, f'Upstream placeholder still present: {bad}'
    assert 'rbyglvwbojitxyazmgap' not in env
    print(f'PASS: {len(services)} Supabase/SMTP service definitions; loopback-only ports, internal network, cron off, functions off, generated keys, PG17 pin.')
    report = {'composeConfiguration': 'passed', 'services': len(services), 'dockerRuntime': 'not-tested', 'productionModified': False}
    (ROOT / '.local/validation.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--compose', default=shutil.which('docker-compose'))
    args = parser.parse_args()
    if not args.compose:
        raise SystemExit('Specify --compose path-to-docker-compose; no daemon required for config validation')
    validate(args.compose)
