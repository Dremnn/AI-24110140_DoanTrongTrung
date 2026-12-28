@echo off
chcp 65001 > nul
title T6 - Trash Robot AI 3D

where python > nul 2>&1
if %errorlevel%==0 (
    python "%~dp0main.py" %*
) else (
    where py > nul 2>&1
    if %errorlevel%==0 (
        py "%~dp0main.py" %*
    ) else if exist "C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python312\python.exe" (
        "C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python312\python.exe" "%~dp0main.py" %*
    ) else (
        echo [LOI] Khong tim thay Python trong he thong!
        pause > nul
        exit /b 1
    )
)

if errorlevel 1 (
    echo.
    echo [LOI] Chuong trinh ket thuc voi loi. Nhan phim bat ky de thoat...
    pause > nul
)
