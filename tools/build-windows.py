# Builds the Windows app:  python3 tools/build-windows.py   ->  dist/LastBreath-<version>-windows.zip
# Unzip it on Windows and run LastBreath.exe. Saves stay on that computer (%APPDATA%\The Last Breath).
# Needs Node.js. The first run downloads @electron/packager and Electron into dist/winbuild (about 100 MB).
import json, os, re, shutil, subprocess, zipfile

ELECTRON = '45.6.1'   # Electron release the app ships with

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
ver = re.search(r"VERSION = '([^']+)'", open('js/state.js').read()).group(1)
subprocess.run(['python3', 'tools-make-sw.py'], check=True)

work = 'dist/winbuild'
src = f'{work}/app'
shutil.rmtree(src, ignore_errors=True)
os.makedirs(src)
for f in ('main.js', 'package.json'):
    shutil.copy(f'tools/windows/{f}', src)
pkg = json.load(open(f'{src}/package.json'))
pkg['version'] = ver + '.0' * (2 - ver.count('.'))          # Electron wants x.y.z
json.dump(pkg, open(f'{src}/package.json', 'w'), indent=2)
os.makedirs(f'{src}/game')
for f in ('index.html', 'manifest.webmanifest'):
    shutil.copy(f, f'{src}/game')
for d in ('css', 'js', 'lib', 'icons', 'audio', 'assets'):
    if os.path.isdir(d): shutil.copytree(d, f'{src}/game/{d}')
# build stamp shown on the title screen, so two copies of the game can be told apart
stamp = subprocess.run(['git', 'log', '-1', '--format=%h %cs'], capture_output=True, text=True).stdout.strip()
open(f'{src}/game/build.txt', 'w').write(stamp)

if not os.path.exists(f'{work}/node_modules/.bin/electron-packager') or not os.path.isdir(f'{work}/node_modules/resedit'):
    subprocess.run(['npm', 'install', '--prefix', work, '--no-save', '@electron/packager@18', 'resedit@2', 'pe-library'], check=True)
out = f'{work}/out'
shutil.rmtree(out, ignore_errors=True)
subprocess.run([f'{work}/node_modules/.bin/electron-packager', src, 'LastBreath', '--platform=win32', '--arch=x64',
                f'--out={out}', f'--electron-version={ELECTRON}', '--asar', '--overwrite', '--app-copyright=LaMelo16flow'], check=True)
folder = f'{out}/LastBreath-win32-x64'

# Game icon on the .exe (made from icons/icon-512.png)
from PIL import Image
ico = f'{work}/LastBreath.ico'
Image.open('icons/icon-512.png').convert('RGBA').save(ico, sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
shutil.copy('tools/windows/seticon.js', f'{work}/seticon.js')
subprocess.run(['node', f'{work}/seticon.js', f'{folder}/LastBreath.exe', ico], check=True)

# Smaller zip: keep only the English language pack (Chromium's UI strings; the game has its own text)
for f in os.listdir(f'{folder}/locales'):
    if f not in ('en-US.pak', 'en-GB.pak'):
        os.remove(f'{folder}/locales/{f}')
zipname = f'dist/LastBreath-{ver}-windows.zip'
with zipfile.ZipFile(zipname, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for dp, _, fs in os.walk(folder):
        for f in fs:
            p = os.path.join(dp, f)
            z.write(p, os.path.join('LastBreath', os.path.relpath(p, folder)))
print(f'{zipname}: {os.path.getsize(zipname) / 1e6:.0f} MB')
