@echo off
setlocal
cd /d %~dp0

title RelPad - Local Server

echo ========================================
echo   RelPad 開発サーバーを開始します
echo ========================================

python serve.py

if %ERRORLEVEL% neq 0 (
    echo.
    echo ----------------------------------------
    echo [エラー] サーバーの起動に失敗しました。
    echo Python がインストールされているか確認してください。
    echo ----------------------------------------
    pause
)

endlocal
