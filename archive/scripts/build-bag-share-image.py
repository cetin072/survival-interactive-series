"""Rebuild site and bag share cards from the current brand masters."""
from pathlib import Path
import subprocess

web = Path(__file__).resolve().parents[1] / 'web'
subprocess.run(['node', '--input-type=module', '-e', """
import {writeIcons, writeShareImages} from './lib/brand-images.mjs';
const root = new URL('./public/', import.meta.url);
await writeIcons(root);
await writeShareImages(root, [], {});
"""], cwd=web, check=True)
