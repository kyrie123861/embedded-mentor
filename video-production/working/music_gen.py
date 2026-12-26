"""Light upbeat background music - pure stdlib synthesis.
Gentle plucked pentatonic arpeggio + soft bass, ~112 BPM, C major.
Output: 16-bit PCM WAV mono 44100Hz, ~96s, low amplitude (mixed under voice)."""
import math, wave, struct, random

SR = 44100
BPM = 112.0
BEAT = 60.0 / BPM            # one beat (quarter) seconds
DUR = 96.0
N = int(SR * DUR)
buf = [0.0] * N

def pluck(freq, start, dur, amp):
    """Karplus-like softened pluck: sine + harmonics with exponential decay."""
    s = int(start * SR)
    e = min(N, s + int(dur * SR))
    for i in range(s, e):
        t = (i - s) / SR
        env = math.exp(-3.2 * t / dur)
        v = (math.sin(2*math.pi*freq*t) + 0.35*math.sin(2*math.pi*freq*2*t)
             + 0.12*math.sin(2*math.pi*freq*3*t)) * env * amp
        buf[i] += v

def bass(freq, start, dur, amp):
    s = int(start * SR)
    e = min(N, s + int(dur * SR))
    for i in range(s, e):
        t = (i - s) / SR
        env = math.exp(-1.8 * t / dur) * min(1.0, t * 60)
        v = math.sin(2*math.pi*freq*t) * env * amp
        buf[i] += v

NOTE = {}
names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
for octv in range(1, 7):
    for i, n in enumerate(names):
        NOTE[f"{n}{octv}"] = 440.0 * (2 ** ((i - 9) / 12.0 + (octv - 4)))

# chord progression: C - G - Am - F (2 bars each pattern, 8th-note arpeggio)
prog = [
    ['C3','G3','E4','G4','C5','G4','E4','G3'],
    ['G2','D3','B3','D4','G4','D4','B3','D3'],
    ['A2','E3','C4','E4','A4','E4','C4','E3'],
    ['F2','C3','A3','C4','F4','C4','A3','C3'],
]
roots = ['C2','G1','A1','F1']
step = BEAT / 2.0          # eighth note
bar = 0.0
t = 0.35                    # lead-in
random.seed(7)
while t < DUR - 3:
    ci = int(bar / 2) % 4
    pat = prog[ci]
    for k in range(16):     # 2 bars of 8th notes
        tt = t + k * step
        if tt >= DUR - 3: break
        note = pat[k % 8]
        if k % 8 in (0, 3, 6):
            pluck(NOTE[note], tt, 1.1, 0.16)
        else:
            if random.random() < 0.75:
                pluck(NOTE[note], tt, 0.8, 0.11)
        if k % 8 == 0:
            bass(NOTE[roots[ci]], tt, BEAT * 3.2, 0.12)
    bar += 2
    t += 2 * 8 * step

# gentle limiter + fade in/out
fade = int(1.5 * SR)
for i in range(N):
    v = buf[i]
    v = math.tanh(v * 1.2) * 0.85
    if i < fade: v *= i / fade
    if i > N - fade: v *= (N - i) / fade
    buf[i] = v

with wave.open(r"D:\Projects\Embedded\video-production\audio\bgm.wav", "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    frames = bytearray()
    for v in buf:
        frames += struct.pack('<h', int(max(-32767, min(32767, v * 32767))))
    w.writeframes(bytes(frames))
print("bgm.wav written", N, "samples")
