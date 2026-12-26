# Generate per-scene voiceover with edge-tts (Xiaoxiao neural voice).
$lines = @{
    0 = "嵌入式项目卡住时，你缺的不是答案，是陪跑。"
    1 = "导入你的工程，它先认识你的板子。"
    2 = "改代码、保存、判卷，每一步都有机器验证。"
    3 = "不用选专家，直接问，自动路由，回答有出处。"
    4 = "踩过的坑自动沉淀，明天的计划由薄弱点生成。"
    5 = "题目来自你自己的项目，记忆曲线决定何时复习。"
    6 = "手册有出处，器件有推荐，模型直接可用。"
    7 = "EmbeddedMentor，从刷题到真机项目，陪你把每一个 Bug 变成长进。"
}
$env:PYTHONIOENCODING = 'utf-8'
foreach ($k in $lines.Keys) {
    $t = $lines[$k]
    $tmp = [IO.Path]::GetTempFileName()
    [IO.File]::WriteAllText($tmp, $t, [Text.Encoding]::UTF8)
    $out = "D:\Projects\Embedded\video-production\audio\vo$k.mp3"
    $txtArg = $t -replace '"', '\"'
    cmd /c "python -I -m edge_tts --voice zh-CN-XiaoxiaoNeural --rate=-4% --text `"$txtArg`" --write-media `"$out`" 2>nul"
    if (Test-Path $out) { "vo$k ok: $((Get-Item $out).Length) bytes" } else { "vo$k FAILED" }
}
