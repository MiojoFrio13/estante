# Kindle por MTP (modelos novos, que aparecem como "Dispositivo portátil", sem letra de unidade)
# Uso: kindle-mtp.ps1 -Mode detect          -> "MTP|<nome>" ou "NONE"
#      kindle-mtp.ps1 -Mode copy -File <arq> -> "OK", "NODOCS" ou "TIMEOUT"
param([string]$Mode = 'detect', [string]$File = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$sh = New-Object -ComObject Shell.Application
$k = $sh.Namespace(17).Items() | Where-Object { $_.Name -match 'Kindle' } | Select-Object -First 1
if (-not $k) { 'NONE'; exit 0 }
if ($Mode -eq 'detect') { "MTP|$($k.Name)"; exit 0 }

$storage = $k.GetFolder.Items() | Select-Object -First 1
$docs = $storage.GetFolder.Items() | Where-Object { $_.Name -eq 'documents' } | Select-Object -First 1
if (-not $docs) { 'NODOCS'; exit 1 }
$df = $docs.GetFolder

$name = [IO.Path]::GetFileName($File)
$base = [IO.Path]::GetFileNameWithoutExtension($File)
# 4 = sem janela de progresso, 16 = "sim para tudo", 1024 = sem diálogo de erro
$df.CopyHere($File, 4 + 16 + 1024)

for ($i = 0; $i -lt 240; $i++) {
  Start-Sleep -Milliseconds 500
  if ($df.Items() | Where-Object { $_.Name -eq $name -or $_.Name -eq $base }) { 'OK'; exit 0 }
}
'TIMEOUT'; exit 1
