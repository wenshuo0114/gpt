@echo off
REM ============================================================
REM  SHUOGPT-Desktop - project clean-up script
REM  Windows: double-click to remove build artifacts inside this
REM  project folder ONLY. Never touches Desktop, system folders,
REM  or node_modules.
REM ============================================================

setlocal enableextensions
pushd "%~dp0"

REM Safety guard: refuse to run from Desktop / system roots.
set "CWD=%CD%"
echo Cleaning project at: %CWD%
echo %CWD% | findstr /I /C:"\Desktop" >nul && goto :refuse
echo %CWD% | findstr /I /R /C:"^[A-Z]:\\$" >nul && goto :refuse
if /I "%CWD%"=="%USERPROFILE%" goto :refuse
if /I "%CWD%"=="%SystemRoot%" goto :refuse

echo.
echo Removing Python cache directories...
for /d /r "%CWD%" %%d in (__pycache__) do (
    if exist "%%d" rmdir /s /q "%%d"
)
for /d /r "%CWD%" %%d in (.pytest_cache) do (
    if exist "%%d" rmdir /s /q "%%d"
)

echo Removing compiled Python files...
for /r "%CWD%" %%f in (*.pyc *.pyo *.pyd) do (
    if exist "%%f" del /f /q "%%f"
)

echo Removing build output directories (project-local only)...
for %%d in (dist build out .vite) do (
    if exist "%CWD%\%%d" (
        echo   - %%d
        rmdir /s /q "%CWD%\%%d"
    )
)

echo Removing installer artifacts at project root...
for %%f in (*.exe *.msi) do (
    if exist "%CWD%\%%f" del /f /q "%CWD%\%%f"
)

echo.
echo Done. node_modules preserved.
goto :end

:refuse
echo.
echo [ABORT] Refusing to run in "%CWD%".
echo         Move clean.bat inside the project folder and try again.

:end
popd
endlocal
pause
