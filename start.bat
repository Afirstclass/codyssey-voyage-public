@echo off
rem 행사 당일 실행: 로컬 서버를 켜고 진행자 창과 스크린 창을 연다 (인터넷 필요 없음)
cd /d "%~dp0"
start "CODYSSEY 서버" cmd /k "npm run preview"
timeout /t 3 /nobreak > nul
start "" chrome --new-window --autoplay-policy=no-user-gesture-required "http://localhost:4173/?view=host"
start "" chrome --new-window --autoplay-policy=no-user-gesture-required "http://localhost:4173/?view=screen"
