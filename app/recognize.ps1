$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$zh = [System.Globalization.CultureInfo]::GetCultureInfo('zh-CN')
$engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($zh)
$stream = [System.IO.MemoryStream]::new()
try {
    if ($env:DESK_MODE -eq 'commands') {
        $choices = [System.Speech.Recognition.Choices]::new([string[]]($env:DESK_PHRASES.Split('|')))
        $builder = [System.Speech.Recognition.GrammarBuilder]::new()
        $builder.Culture = $zh
        $builder.Append($choices)
        $grammar = [System.Speech.Recognition.Grammar]::new($builder)
    } else {
        $grammar = [System.Speech.Recognition.DictationGrammar]::new()
    }
    $engine.LoadGrammar($grammar)
    [Console]::OpenStandardInput().CopyTo($stream)
    $stream.Position = 0
    $engine.SetInputToWaveStream($stream)
    $result = $engine.Recognize([TimeSpan]::FromSeconds(6))
    if ($null -eq $result) {
        [Console]::WriteLine('{}')
    } else {
        $content = [ordered]@{text=$result.Text; confidence=$result.Confidence}
        [Console]::WriteLine((ConvertTo-Json -Compress -InputObject $content))
    }
} finally {
    $stream.Dispose()
    $engine.Dispose()
}
