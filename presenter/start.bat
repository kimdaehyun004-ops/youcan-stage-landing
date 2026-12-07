@echo off
chcp 65001 >nul
setlocal
set "PORT=8123"
set "URL=http://localhost:%PORT%/presenter/"
cd /d "%~dp0.."

rem --- 설치돼 있는 것 중 하나를 골라 로컬 서버로 쓴다 ---
set "CMD="

py -3 --version >nul 2>nul
if not errorlevel 1 set "CMD=py -3 -m http.server %PORT% --bind 127.0.0.1"

if not defined CMD (
  python --version >nul 2>nul
  if not errorlevel 1 set "CMD=python -m http.server %PORT% --bind 127.0.0.1"
)

if not defined CMD (
  node --version >nul 2>nul
  if not errorlevel 1 set "CMD=npx --yes http-server -p %PORT% -a 127.0.0.1 -c-1"
)

if not defined CMD goto NOTHING

echo.
echo   유캔 프리젠터
echo   --------------------------------------------
echo   주소 : %URL%
echo   브라우저 : Chrome 또는 Edge 에서 여세요
echo   종료 : 이 창을 닫으면 서버가 멈춥니다
echo.
start "" "%URL%"
%CMD%
goto :eof

:NOTHING
echo.
echo   Python 도 Node.js 도 찾지 못했습니다.
echo.
echo   [권장] Microsoft Store 에서 "Python" 을 설치하면 (클릭 두 번, 무료)
echo          이 창을 다시 실행했을 때 바로 동작합니다.
echo          또는 https://www.python.org/downloads/ 에서 설치
echo          (설치 화면에서 "Add python.exe to PATH" 체크)
echo.
echo   [지금 바로] 아무것도 설치하지 않고 윈도우 기본 PowerShell 로
echo               실행해 볼 수도 있습니다.
echo.
choice /c YN /n /m "   지금 PowerShell 로 실행할까요? (Y/N) "
if errorlevel 2 goto :eof

echo.
echo   주소 : %URL%
echo.
start "" "%URL%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port %PORT%
