"""Generate per-scene voiceover via edge-tts Xiaoxiao neural voice."""
import asyncio, pathlib
import edge_tts

VOICE = "zh-CN-XiaoxiaoNeural"
RATE = "-4%"
OUT = pathlib.Path(r"D:\Projects\Embedded\video-production\audio")

lines = pathlib.Path(r"D:\Projects\Embedded\video-production\working\vo_lines.txt").read_text(encoding="utf-8").strip().splitlines()

async def one(i, text):
    out = OUT / f"vo{i}.mp3"
    com = edge_tts.Communicate(text, VOICE, rate=RATE)
    await com.save(str(out))
    print(f"vo{i} ok {out.stat().st_size} bytes")

async def main():
    for i, t in enumerate(lines):
        await one(i, t.strip())

asyncio.run(main())
