@echo off
title FuniStore - Mo ket noi khac mang (Cloudflare Tunnel)
echo Dang mo duong dan online toi backend cong 8080...
echo Copy link https://....trycloudflare.com ben duoi de dan vao "Doi link server" trong app neu can.
echo (Giu cua so nay mo trong suot luc dien thoai dung app)
echo.
if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" (
  "C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:8080
) else if exist "C:\Program Files\cloudflared\cloudflared.exe" (
  "C:\Program Files\cloudflared\cloudflared.exe" tunnel --url http://localhost:8080
) else (
  cloudflared tunnel --url http://localhost:8080
)
pause
