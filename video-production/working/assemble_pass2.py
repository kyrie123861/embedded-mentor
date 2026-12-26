"""Assemble pass 2: S7 flashcuts + name card, concat, burn ASS subs, mix audio."""
import os, subprocess, sys

ROOT = r"D:\Projects\Embedded\video-production"
TAKES = os.path.join(ROOT, "takes")
WORK = os.path.join(ROOT, "working")
OUT = os.path.join(ROOT, "out")
FF = r"C:\ProgramData\chocolatey\bin\ffmpeg.exe"
FONT = "msyhbd.ttc"

def run(args):
    r = subprocess.run([FF, "-y", "-hide_banner", "-loglevel", "error"] + args,
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=WORK)
    if r.returncode != 0:
        print("FFMPEG FAIL:", " ".join(args)[-200:])
        print(r.stderr[-1200:] if r.stderr else "")
        sys.exit(1)

def dt(text, x, y, size, color="white", box=False, path=None):
    p = path or ("txt_%s.txt" % text[:8].encode("utf-8").hex()[:10])
    full = os.path.join(WORK, p)
    with open(full, "w", encoding="utf-8") as f:
        f.write(text)
    s = "drawtext=fontfile=%s:fontsize=%d:fontcolor=%s:x=%d:y=%d:textfile=%s" % (FONT, size, color, x, y, p)
    return s + (":box=1:boxcolor=0x1A1A1ACC:boxborderw=10" if box else "")

# ---- S7: 9 flash cuts (0.9s each) ----
cuts = [
    ("s0_v2.mp4", 5.2), ("s1_v4.mp4", 8.5), ("s2_final2.mp4", 10.5),
    ("s3_v2.mp4", 154.0), ("s5_learn.mp4", 39.0), ("s5_learn.mp4", 90.0),
    ("s4_bug.mp4", 10.5), ("s6_assets.mp4", 7.0), ("s6_assets.mp4", 45.0),
]
segs = []
for i, (f, t) in enumerate(cuts):
    o = "s7_seg%d.mp4" % i
    run(["-i", os.path.join(TAKES, f),
         "-vf", "trim=start=%.3f:end=%.3f,setpts=PTS-STARTPTS" % (t, t + 0.9),
         "-an", "-c:v", "libx264", "-preset", "veryfast",
         "-crf", "18", "-pix_fmt", "yuv420p", o])
    segs.append(o)
with open(os.path.join(WORK,"s7_list.txt"), "w") as f:
    for s in segs:
        f.write("file '%s'\n" % s)
run(["-f", "concat", "-safe", "0", "-i", "s7_list.txt", "-c", "copy", "s7_cuts.mp4"])

# ---- S7 name card (5.9s) ----
graph = ("[0:v]" + ",".join([
    dt("EmbeddedMentor", 560, 400, 110, "white"),
    dt("从刷题到真机项目 · 项目陪跑型 AI 工作台", 500, 580, 36, "0xE8862C"),
    dt("v2.4.8", 900, 650, 28, "0xAAAAAA"),
    dt("功能演示", 24, 20, 26, "white", box=True),
]) + "[v]")
with open(os.path.join(WORK,"s7_graph.txt"), "w", encoding="ascii") as f:
    f.write(graph)
run(["-f", "lavfi", "-i", "color=c=0x141414:s=1920x1080:d=5.9:r=30",
     "-filter_complex_script", "s7_graph.txt", "-map", "[v]",
     "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "s7_card.mp4"])

with open(os.path.join(WORK,"s7_list.txt"), "a") as f:
    f.write("file 's7_card.mp4'\n")
run(["-f", "concat", "-safe", "0", "-i", "s7_list.txt", "-c", "copy", os.path.join(OUT, "clip_s7.mp4")])

# ---- concat all scenes ----
scenes = ["clip_s0.mp4", "clip_s1.mp4", "clip_s2.mp4", "clip_s3.mp4",
          "clip_s4.mp4", "clip_s5.mp4", "clip_s6.mp4", "clip_s7.mp4"]
with open(os.path.join(WORK,"all_list.txt"), "w") as f:
    for s in scenes:
        f.write("file '%s'\n" % os.path.join(OUT, s).replace("\\", "/"))
run(["-f", "concat", "-safe", "0", "-i", "all_list.txt", "-c", "copy", "final_silent.mp4"])

# ---- subtitles ----
subs = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,Microsoft YaHei,44,&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,-1,0,0,0,100,100,0,0,1,2.2,1.2,2,60,60,64,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.40,0:00:05.60,Sub,,0,0,0,,嵌入式项目卡住时，\\N你缺的不是答案，是陪跑。
Dialogue: 0,0:00:06.30,0:00:13.60,Sub,,0,0,0,,导入你的工程，\\N它先认识你的板子。
Dialogue: 0,0:00:14.30,0:00:29.50,Sub,,0,0,0,,改代码、保存、判卷，\\N每一步都有机器验证。
Dialogue: 0,0:00:30.30,0:00:39.50,Sub,,0,0,0,,不用选专家，直接问，\\N自动路由，回答有出处。
Dialogue: 0,0:00:40.30,0:00:49.50,Sub,,0,0,0,,踩过的坑自动沉淀，\\N明天的计划由薄弱点生成。
Dialogue: 0,0:00:50.30,0:01:01.50,Sub,,0,0,0,,题目来自你自己的项目，\\N记忆曲线决定何时复习。
Dialogue: 0,0:01:02.30,0:01:15.50,Sub,,0,0,0,,手册有出处，器件有推荐，\\N模型直接可用。
Dialogue: 0,0:01:16.30,0:01:29.50,Sub,,0,0,0,,EmbeddedMentor，\\N从刷题到真机项目，\\N陪你把每一个 Bug 变成长进。
"""
with open(os.path.join(ROOT, "subs", "subtitles.ass"), "w", encoding="utf-8-sig") as f:
    f.write(subs)

# ---- audio mix: 8 VO lines + BGM ----
delays = [400, 6300, 14300, 30300, 40300, 50300, 62300, 76300]
ins = []
for i in range(8):
    ins += ["-i", os.path.join(ROOT, "audio", "vo%d.mp3" % i)]
ins += ["-i", os.path.join(ROOT, "audio", "bgm.wav")]
fc = []
for i, d in enumerate(delays):
    fc.append("[%d:a]adelay=%d:all=1[v%d]" % (i + 1, d, i))
fc.append("[9:a]atrim=0:90,volume=0.16,afade=t=in:st=0:d=1.5,afade=t=out:st=87:d=3[bg]")
mix = "".join("[v%d]" % i for i in range(8)) + "[bg]amix=inputs=9:duration=longest:normalize=0[ao]"
fc.append(mix)
with open(os.path.join(WORK,"audio_graph.txt"), "w", encoding="ascii") as f:
    f.write(";".join(fc))

run(["-i", "final_silent.mp4"] + ins +
    ["-filter_complex_script", "audio_graph.txt", "-map", "0:v", "-map", "[ao]",
     "-vf", "ass=subtitles.ass",
     "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
     "-c:a", "aac", "-b:a", "192k", "-shortest",
     os.path.join(OUT, "EmbeddedMentor_v2.4.8_90s.mp4")])

r = subprocess.run([r"C:\ProgramData\chocolatey\bin\ffprobe.exe", "-v", "error",
                    "-show_entries", "format=duration", "-of",
                    "default=noprint_wrappers=1:nokey=1",
                    os.path.join(OUT, "EmbeddedMentor_v2.4.8_90s.mp4")], capture_output=True, text=True)
print("FINAL duration:", r.stdout.strip())
print("PASS2 done")
