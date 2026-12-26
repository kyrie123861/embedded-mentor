# Restore app DB to pre-session baseline and verify.
Stop-Process -Name embedded-mentor -Force -Confirm:$false -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
$live = "$env:LOCALAPPDATA\com.embeddedmentor.workbench"
$bak = "D:\Projects\Embedded\video-production\backup\embedded_mentor.db.bak"
Copy-Item $bak "$live\embedded_mentor.db" -Force
Remove-Item "$live\embedded_mentor.db-wal","$live\embedded_mentor.db-shm" -Force -ErrorAction SilentlyContinue
$env:PYTHONIOENCODING = 'utf-8'
python -I -c @"
import sqlite3, json, io, sys
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
con = sqlite3.connect(r'C:\Users\OMEN\AppData\Local\com.embeddedmentor.workbench\embedded_mentor.db')
v = con.execute('SELECT value FROM app_state_kv WHERE key=?', ('root_v23',)).fetchone()
d = json.loads(v[0])
projs = d.get('projects', [])
print('projects:', [(p.get('name'), p.get('path')) for p in projs])
print('providers:', [p.get('name') for p in d.get('providers', [])])
plan = d.get('dailyPlan', {})
print('plan items:', len(plan.get('items', [])))
"@