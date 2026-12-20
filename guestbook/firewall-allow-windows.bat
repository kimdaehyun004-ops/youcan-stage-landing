@echo off
chcp 65001 > nul
REM 방명록 서버(TCP 3000번 포트)로 태블릿이 접속할 수 있게 Windows 방화벽을 엽니다.
REM 인터넷 없는 공유기는 Windows가 "공용 네트워크"로 분류해 기본적으로 접속을 막기 때문에 필요합니다.
REM 마우스 오른쪽 버튼 → "관리자 권한으로 실행" 하세요. (처음 한 번만)

net session > nul 2>&1
if %errorlevel% neq 0 (
  echo.
  echo  [!] 관리자 권한이 필요합니다.
  echo      이 파일을 마우스 오른쪽 버튼으로 누르고 "관리자 권한으로 실행"을 선택하세요.
  echo.
  pause
  exit /b 1
)

netsh advfirewall firewall delete rule name="YoucanGuestbook-3000" > nul 2>&1
netsh advfirewall firewall add rule name="YoucanGuestbook-3000" dir=in action=allow protocol=TCP localport=3000 profile=any
if %errorlevel% equ 0 (
  echo.
  echo  [OK] 방화벽 허용 완료: 태블릿에서 이 노트북의 3000번 포트로 접속할 수 있습니다.
  echo       (개인/공용 네트워크 모두 적용)
) else (
  echo.
  echo  [!] 방화벽 설정에 실패했습니다. 아래 README의 "직접 설정" 방법을 참고하세요.
)
echo.
pause
