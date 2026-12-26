"""Assemble pass 1 v2: textfile drawtext + filter_complex_script (no CLI quoting issues)."""
import json, os, subprocess, sys

ROOT = r"D:\Projects\Embedded\video-production"
TAKES = os.path.join(ROOT, "takes")
WORK = os.path.join(ROOT, "working")
OUT = os.path.join(ROOT, "out")
FF = r"C:\ProgramData\chocolatey\bin\ffmpeg.exe"
FP = r"C:\ProgramData\chocolatey\bin\ffprobe.exe"
FONT = "C:/Windows/Fonts/msyhbd.ttc"
TEXTS = json.load(open(os.path.join(WORK, "overlay_texts.json"), encoding="utf-8-sig"))
ORANGE = "0xE8862C"
_n = [0]

def run(args):
    r = subprocess.run([FF, "-y", "-hide_banner", "-loglevel", "error"] + args,
                       capture_output=True, text=True, encoding="utf-8", errors="replace",
                       cwd=WORK)
    if r.returncode != 0:
        print("FFMPEG FAIL for args ending:", " ".join(args)[-200:])
        print(r.stderr[-1200:] if r.stderr else "(no stderr)")
        sys.exit(1)

def dur(path):
    r = subprocess.run([FP, "-v", "error", "-show_entries", "format=duration",
                        "-of", "default=noprint_wrappers=1:nokey=1", path], capture_output=True, text=True)
    return float(r.stdout.strip())

def write_text(text):
    _n[0] += 1
    p = os.path.join(WORK, "txt_%d.txt" % _n[0])
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)
    return "txt_%d.txt" % _n[0]

def dt(text, x, y, size, color="white", box=False, enable=None):
    t = write_text(text)
    s = "drawtext=fontfile=msyhbd.ttc:fontsize=%d:fontcolor=%s:x=%d:y=%d:textfile=%s" % (size, color, x, y, t)
    if enable:
        s += ":enable='between(t,%s)'" % enable
    return s + (":box=1:boxcolor=0x1A1A1ACC:boxborderw=10" if box else "")

TAG = dt(TEXTS["tag"], 24, 20, 26, "white", box=True)
def mtag(text): return dt(text, 1548, 1004, 30, ORANGE, box=True)

def seg_clip(src, a, b, speed, idx, name):
    outp = os.path.join(WORK, "%s_seg%d.mp4" % (name, idx))
    vf = "trim=start=%.3f:end=%.3f,setpts=PTS-STARTPTS,setpts=PTS/%.4f" % (a, b, speed)
    run(["-i", src, "-vf", vf, "-an", "-c:v", "libx264",
         "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", outp])
    return outp

def build_scene(name, segs, target, overlays, fade_in=False, fade_out=False, blur=None):
    files, total = [], 0.0
    for i, (src, a, b, sp) in enumerate(segs):
        f = seg_clip(src, a, b, sp, i, name)
        files.append(f); total += (b - a) / sp
    if total < target - 0.05:
        padded = files[-1].replace(".mp4", "_pad.mp4")
        run(["-i", files[-1], "-vf", "tpad=stop_mode=clone:stop_duration=%.2f" % (target - total),
             "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", padded])
        files[-1] = padded
    lst = os.path.join(WORK, "%s_list.txt" % name)
    with open(lst, "w") as f:
        for s in files: f.write("file '%s'\n" % s.replace("\\", "/"))
    cat = os.path.join(WORK, "%s_cat.mp4" % name)
    run(["-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", cat])
    src_clip = cat
    if blur:
        blurred = os.path.join(WORK, "%s_blur.mp4" % name)
        g = os.path.join(WORK, "%s_blurgraph.txt" % name)
        with open(g, "w", encoding="ascii") as f:
            f.write(blur)
        run(["-i", cat, "-filter_complex_script", g, "-map", "[v]", "-an",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", blurred])
        src_clip = blurred
    outp = os.path.join(OUT, "clip_%s.mp4" % name)
    chain = []
    if fade_in: chain.append("fade=t=in:st=0:d=0.5")
    chain += overlays
    if fade_out: chain.append("fade=t=out:st=%.2f:d=1.0" % (target - 1.0))
    graph = "[0:v]" + ",".join(chain) + "[v]\n"
    g = os.path.join(WORK, "%s_graph.txt" % name)
    with open(g, "w", encoding="ascii") as f:
        f.write(graph)
    run(["-i", src_clip, "-filter_complex_script", g, "-map", "[v]", "-t", "%.2f" % target, "-an",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", outp])
    print("scene %s -> %.2fs" % (name, dur(outp)))
    return outp

T = lambda p: os.path.join(TAKES, p)

s0 = build_scene("s0", [(T("s0_v2.mp4"), 0.7, 7.7, 1.0)], 6.0,
    [dt(TEXTS["title"], 470, 420, 84, "0x1A1A1A"),
     dt("EMBEDDEDMENTOR " + TEXTS["product_ver"], 470, 552, 34, ORANGE)],
    fade_in=True)

s1 = build_scene("s1",
    [(T("s1_v4.mp4"), 3.6, 12.6, 1.8), (T("s1_finish.mp4"), 0.9, 7.9, 2.9)], 8.0,
    [mtag(TEXTS["tags"]["s1"])])

s2 = build_scene("s2",
    [(T("s2_final2.mp4"), 1.0, 5.2, 2.0), (T("s2_final2.mp4"), 5.2, 9.8, 2.0),
     (T("s2_final2.mp4"), 9.8, 11.8, 1.0), (T("s2_final2.mp4"), 12.0, 24.0, 5.0),
     (T("s2_final2.mp4"), 24.5, 29.2, 2.0), (T("s2_final2.mp4"), 29.2, 32.0, 2.0),
     (T("s2_final2.mp4"), 47.5, 56.5, 2.5)], 16.0,
    [mtag(TEXTS["tags"]["s2"])])

s3 = build_scene("s3",
    [(T("s3_v2.mp4"), 27.0, 32.0, 2.0), (T("s3_v2.mp4"), 66.0, 71.0, 2.0),
     (T("s3_v2.mp4"), 107.0, 112.5, 2.0), (T("s3_v2.mp4"), 150.0, 157.5, 2.5)], 10.0,
    [mtag(TEXTS["tags"]["s3"])])

s4 = build_scene("s4",
    [(T("s4_bug.mp4"), 0.8, 3.0, 1.0), (T("s4_bug.mp4"), 6.3, 9.2, 2.0),
     (T("s4_bug.mp4"), 9.8, 12.8, 1.5), (T("s4_bug.mp4"), 16.0, 22.0, 2.5),
     (T("s4_bug.mp4"), 23.5, 29.5, 2.5)], 10.0,
    [mtag(TEXTS["tags"]["s4a"]), dt(TEXTS["tags"]["s4b"], 1548, 1004, 30, ORANGE, box=True, enable="4.6,10")])

s5 = build_scene("s5",
    [(T("s5_learn.mp4"), 1.0, 3.0, 1.5), (T("s5_learn.mp4"), 8.0, 13.0, 2.0),
     (T("s5_learn.mp4"), 37.0, 43.0, 2.0), (T("s5_learn.mp4"), 44.0, 47.0, 2.0),
     (T("s5_learn.mp4"), 88.5, 94.5, 1.5)], 12.0,
    [dt(TEXTS["tags"]["s5a"], 1548, 1004, 30, ORANGE, box=True, enable="0,8.7"),
     dt(TEXTS["tags"]["s5b"], 1548, 1004, 30, ORANGE, box=True, enable="8.7,12")])

s6 = build_scene("s6",
    [(T("s6_assets.mp4"), 1.0, 3.6, 1.6), (T("s6_assets.mp4"), 6.0, 9.0, 1.8),
     (T("s6_assets.mp4"), 14.4, 21.0, 2.6), (T("s6_assets.mp4"), 21.5, 25.0, 1.9),
     (T("s6b_settings.mp4"), 7.0, 10.5, 2.3), (T("s6b_settings.mp4"), 13.5, 26.0, 2.4)], 14.0,
    [dt(TEXTS["tags"]["s6a"], 1548, 1004, 30, ORANGE, box=True, enable="0,3.6"),
     dt(TEXTS["tags"]["s6b"], 1548, 1004, 30, ORANGE, box=True, enable="3.6,8.0"),
     dt(TEXTS["tags"]["s6c"], 1548, 1004, 30, ORANGE, box=True, enable="8.0,14")],
    blur="split[a][b];[b]crop=320:100:1290:225,boxblur=14[bl];[a][bl]overlay=1290:225:enable='between(t,7.5,14)'[v]")

print("PASS1 done")
