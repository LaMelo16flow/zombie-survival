# Builds the itch.io upload:  python3 tools/build-itch.py   →  dist/deadground-<version>-itch.zip
# Upload it on itch.io as an HTML game ("This file will be played in the browser"), viewport 1280x720,
# with "Fullscreen button" and "Mobile friendly" (landscape) ticked.
# itch.io refuses HTML5 zips with more than 1000 files, so the script stops if the game ever gets that big.
import os, re, subprocess, zipfile

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
ver = re.search(r"VERSION = '([^']+)'", open('js/state.js').read()).group(1)
subprocess.run(['python3', 'tools-make-sw.py'], check=True)          # offline cache list must match the files

KEEP_FILES = ['index.html', 'manifest.webmanifest', 'sw.js']
KEEP_DIRS = ['css', 'js', 'lib', 'icons', 'audio', 'assets']        # no saves/, tools/, dev log or repo files
files = [f for f in KEEP_FILES if os.path.exists(f)]
for d in KEEP_DIRS:
    for dp, _, fs in os.walk(d):
        files += [os.path.join(dp, f) for f in fs if not f.startswith('.')]

if len(files) > 1000:
    raise SystemExit(f'{len(files)} files: itch.io allows at most 1000 in an HTML5 zip.')
os.makedirs('dist', exist_ok=True)
out = f'dist/deadground-{ver}-itch.zip'
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(files):
        z.write(f, f.replace(os.sep, '/'))
print(f'{out}: {len(files)} files, {os.path.getsize(out) / 1e6:.1f} MB')
