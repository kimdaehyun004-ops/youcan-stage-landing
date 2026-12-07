# 유캔 프리젠터 — 아무것도 설치하지 않고 쓰는 로컬 서버
#
# 윈도우에 기본으로 들어 있는 PowerShell 만 사용합니다.
# 보통은 start.bat 이 알아서 Python / Node 를 먼저 찾아 쓰고,
# 둘 다 없을 때만 이 파일을 씁니다.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1
#
# 멈추려면 이 창을 닫거나 Ctrl+C.

param([int]$Port = 8123)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8';  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml';  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'
  '.gif'  = 'image/gif';      '.ico' = 'image/x-icon'; '.webp' = 'image/webp'
  '.pdf'  = 'application/pdf';'.wasm' = 'application/wasm'
  '.ttf'  = 'font/ttf'; '.otf' = 'font/otf'; '.woff' = 'font/woff'; '.woff2' = 'font/woff2'
  '.txt'  = 'text/plain; charset=utf-8'; '.md' = 'text/plain; charset=utf-8'
}

try {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
  $listener.Start()
} catch {
  Write-Host ""
  Write-Host "  포트 $Port 를 쓸 수 없습니다. 이미 서버가 떠 있거나 다른 프로그램이 쓰는 중입니다." -ForegroundColor Red
  Write-Host "  이미 떠 있는 거라면 브라우저에서 http://localhost:$Port/presenter/ 를 열어보세요."
  Write-Host ""
  Read-Host "  엔터를 누르면 닫힙니다"
  exit 1
}

Write-Host ""
Write-Host "  유캔 프리젠터  ->  http://localhost:$Port/presenter/" -ForegroundColor Yellow
Write-Host "  (이 창을 닫으면 서버가 멈춥니다)"
Write-Host ""

while ($true) {
  $client = $null
  try {
    $client = $listener.AcceptTcpClient()
    $client.ReceiveTimeout = 1000
    $client.SendTimeout = 20000
    $client.NoDelay = $true
    $stream = $client.GetStream()
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII)

    $requestLine = $reader.ReadLine()
    if ([string]::IsNullOrWhiteSpace($requestLine)) { $client.Close(); continue }
    # 나머지 헤더는 읽어서 버린다
    while ($true) { $h = $reader.ReadLine(); if ($null -eq $h -or $h -eq '') { break } }

    $parts = $requestLine.Split(' ')
    $urlPath = if ($parts.Length -ge 2) { $parts[1] } else { '/' }
    $urlPath = $urlPath.Split('?')[0].Split('#')[0]
    try { $urlPath = [System.Uri]::UnescapeDataString($urlPath) } catch { }
    if ($urlPath.EndsWith('/')) { $urlPath += 'index.html' }

    $rel = $urlPath.TrimStart('/').Replace('/', '\')
    $body = $null
    $status = '200 OK'
    $ctype = 'application/octet-stream'

    try {
      $full = [System.IO.Path]::GetFullPath((Join-Path $root $rel))
    } catch {
      $full = $null
    }

    if ($null -eq $full -or -not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
      $status = '403 Forbidden'
      $ctype = 'text/plain; charset=utf-8'
      $body = [System.Text.Encoding]::UTF8.GetBytes('403')
    } elseif (Test-Path -LiteralPath $full -PathType Leaf) {
      $body = [System.IO.File]::ReadAllBytes($full)
      $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
      if ($mime.ContainsKey($ext)) { $ctype = $mime[$ext] }
    } else {
      $status = '404 Not Found'
      $ctype = 'text/plain; charset=utf-8'
      $body = [System.Text.Encoding]::UTF8.GetBytes("404 : $urlPath")
    }

    $header = "HTTP/1.1 $status`r`n" +
              "Content-Type: $ctype`r`n" +
              "Content-Length: $($body.Length)`r`n" +
              "Cache-Control: no-store`r`n" +
              "Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
  } catch {
    # 끊긴 연결·타임아웃은 그냥 넘어간다
  } finally {
    if ($client) { try { $client.Close() } catch { } }
  }
}
