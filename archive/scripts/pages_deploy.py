"""Resolve the deployment belonging to the tested commit, using only barodaebi hosts."""
import argparse
import json
import os
import re
import sys
import time
import urllib.request
from urllib.error import URLError
from urllib.parse import urlsplit

ORIGIN = 'https://barodaebi.pages.dev'
HOST = r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.barodaebi\.pages\.dev'


def preview_origin(url):
    return bool(re.fullmatch('https://' + HOST, url))


def read_json(url, headers=None):
    request = urllib.request.Request(url, headers={'User-Agent': 'barodaebi-deployment-check/1.0', **(headers or {})})
    with urllib.request.urlopen(request, timeout=5) as response:
        if urlsplit(response.url).netloc != urlsplit(url).netloc:
            raise ValueError('unexpected redirect')
        return json.load(response)


def verify(base, sha, context):
    if not re.fullmatch(r'[a-f0-9]{40}', sha or ''):
        raise ValueError('invalid expected SHA')
    if not (preview_origin(base) if context == 'preview' else base == ORIGIN):
        raise ValueError('unexpected deployment host')
    meta = read_json(base + '/deploy-meta.json?verify=' + sha)
    if (meta.get('provider'), meta.get('context'), meta.get('commit_ref')) != ('cloudflare-pages', context, sha):
        raise ValueError(f'{base} returned {meta}')
    return meta


def candidates(sha, branch):
    repo = 'cetin072/survival-interactive-series'
    headers = {'Accept': 'application/vnd.github+json'}
    if os.getenv('GH_TOKEN'):
        headers['Authorization'] = 'Bearer ' + os.environ['GH_TOKEN']
    try:
        runs = read_json(f'https://api.github.com/repos/{repo}/commits/{sha}/check-runs?per_page=100', headers)
        for run in runs['check_runs']:
            if run['name'] == 'Cloudflare Pages: barodaebi' and run.get('conclusion') == 'success':
                for url in re.findall('https://' + HOST + r'(?=[\x27"\s/<])', run['output'].get('summary') or ''):
                    yield url
    except (URLError, ValueError, OSError) as error:
        print(f'Cloudflare check lookup: {error}', file=sys.stderr)
    label = re.sub('[^a-z0-9-]', '-', branch.lower())[:63].strip('-')
    if label:
        yield 'https://' + label + '.barodaebi.pages.dev'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('sha')
    parser.add_argument('--branch')
    args = parser.parse_args()
    deadline = time.monotonic() + 900
    reason = 'no deployment found'
    while time.monotonic() < deadline:
        urls = candidates(args.sha, args.branch) if args.branch else [ORIGIN]
        for url in dict.fromkeys(urls):
            try:
                verify(url, args.sha, 'preview' if args.branch else 'production')
                print(url)
                return
            except (OSError, ValueError) as error:
                reason = f'{url}: {error}'
        print(reason, file=sys.stderr, flush=True)
        time.sleep(min(10, max(0, deadline - time.monotonic())))
    sys.exit(f'Deployment {args.sha} timed out: {reason}')


if __name__ == '__main__':
    main()
