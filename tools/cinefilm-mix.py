#!/usr/bin/env python3
"""Cut the frames from tools/cinefilm.mjs into one film with its sound.
   python3 tools/cinefilm-mix.py <film folder> <out.mp4>
Each scene becomes its own H.264 file (short fade in/out to black inside it), the files are joined with the concat
demuxer, and the sound is laid under: the narration lines on the frames they started, the score cues (each plays until
the next cue), an ambience bed per scene, and a blade hit for every Burned that falls in a cut-scene."""
import json, os, subprocess, sys, random

src, out = sys.argv[1], sys.argv[2]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = json.load(open(os.path.join(src, 'cues.json')))
FPS = 30
AMB = {'prologue': 'amb_ruins_night_1', 'wake': 'amb_bunker_1', 'elias': 'amb_ruins_day_1', 'courtyard': 'amb_ruins_day_1', 'wreck': 'amb_ruins_day_1', 'glass': 'amb_ruins_day_1'}
run = lambda a: subprocess.run(a, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

scenes = [s for s in J['scenes'] if s.get('dir')]
tmp = os.path.join(src, '_cut'); os.makedirs(tmp, exist_ok=True)
parts, t = [], 0.0
for s in scenes:
    n = len([f for f in os.listdir(s['dir']) if f.endswith('.jpg')]); d = n / FPS
    s['t'], s['dur'] = t, d; t += d
    part = os.path.join(tmp, s['name'] + '.mp4')
    if not os.path.exists(part):
        work = part[:-4] + '.tmp.mp4'
        run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-pattern_type', 'glob', '-i', os.path.join(s['dir'], '*.jpg'),
             '-vf', f'fade=in:st=0:d=0.35,fade=out:st={max(0, d - 0.4):.3f}:d=0.4,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-r', str(FPS), work])
        os.rename(work, part)
    parts.append(part)
total = t
with open(os.path.join(tmp, 'list.txt'), 'w') as f:
    for p in parts: f.write(f"file '{p}'\n")
video = os.path.join(tmp, 'video.mp4')
run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', os.path.join(tmp, 'list.txt'), '-c', 'copy', video])

# when (in the film) did each cue happen: frames inside a filmed scene only
def at(f):
    for s in scenes:
        if s['f0'] <= f < s['f0'] + s['frames']: return s['t'] + (f - s['f0']) / FPS
    return None
def scene_of(f):
    for s in scenes:
        if s['f0'] <= f < s['f0'] + s['frames']: return s['name']
def first(f):
    for s in scenes:
        if s['f0'] <= f < s['f0'] + s['frames']: return s['f0']
ins, mix = [], []
def add(path, start, vol=1.0, dur=None, fin=0.0, fout=0.0, loop=False):
    i = len(ins)
    ins.extend((['-stream_loop', '-1'] if loop else []) + ['-i', path])
    f = f'[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo'
    if dur is not None: f += f',atrim=0:{dur:.3f}'
    if fin: f += f',afade=in:st=0:d={fin}'
    if fout and dur: f += f',afade=out:st={max(0, dur - fout):.3f}:d={fout}'
    f += f',volume={vol},adelay={int(start * 1000)}|{int(start * 1000)}[a{i}]'
    mix.append(f)
cues = J['cues']
music = [(0.0, 'theme')] + [(at(c['f']), c['name']) for c in cues if c['kind'] == 'music' and at(c['f']) is not None]   # the title theme under the prologue
ded = []   # a cue the next one overrides at once, or the same piece again, changes nothing
for i, (st, name) in enumerate(music):
    if i + 1 < len(music) and music[i + 1][0] - st < 0.5: continue
    if ded and ded[-1][1] == name: continue
    ded.append((st, name))
music = ded
for i, (st, name) in enumerate(music):
    if not name: continue
    end = music[i + 1][0] if i + 1 < len(music) else total
    add(os.path.join(root, 'audio/music', name + '.ogg'), st, 0.42, max(0.5, end - st + 1.5), 2.0, 2.0)
for c in cues:
    st = at(c['f'])
    if st is None: continue
    if c['kind'] == 'voice': add(os.path.join(root, c['file']), st, 1.0)
    if c['kind'] == 'kill' and scene_of(c['f']) == 'elias' and c['f'] > first(c['f']) + 3: add(os.path.join(root, 'audio/sfx', f'hit_blade_{random.randint(1, 5)}.ogg'), st, 0.55)
for s in scenes:
    a = AMB.get(s['name'], 'amb_camp_1')
    add(os.path.join(root, 'audio/sfx', a + '.ogg'), s['t'], 0.32, s['dur'], 0.4, 0.5, loop=True)
graph = ';'.join(mix) + ';' + ''.join(f'[a{i}]' for i in range(len(mix))) + f'amix=inputs={len(mix)}:normalize=0:dropout_transition=0,alimiter=limit=0.9,atrim=0:{total:.3f}[out]'
run(['ffmpeg', '-y', '-v', 'error', '-i', video] + ins + ['-filter_complex', graph, '-map', '0:v', '-map', '[out]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', out + '.tmp.mp4'])
os.rename(out + '.tmp.mp4', out)
print(f'{out}: {total:.1f} s, {len(scenes)} scenes')
