@echo off
chcp 936 >nul
setlocal
rem Fiffel 启动脚本：每次重新构建最新源码、退出残留旧实例并启动 out 产物
title Fiffel

set "REPO_DIR=%~dp0"
if "%REPO_DIR:~-1%"=="\" set "REPO_DIR=%REPO_DIR:~0,-1%"
set "HAS_HASH="
if not "%REPO_DIR:#=%"=="%REPO_DIR%" set "HAS_HASH=1"

echo.
echo ============================================================
echo   Fiffel 启动脚本
echo ============================================================
echo 仓库目录：%REPO_DIR%
echo.

if exist "%REPO_DIR%\package.json" goto :repo_ok
echo [错误] 在脚本所在目录未找到 package.json：%REPO_DIR%
echo [建议] 请把 start.cmd 放在仓库根目录后再双击运行。
set "EXIT_CODE=1"
goto :fail_pause

:repo_ok
cd /d "%REPO_DIR%"
if not errorlevel 1 goto :cd_ok
echo [错误] 无法切换到仓库目录：%REPO_DIR%
echo [建议] 检查目录是否存在以及当前账户是否有访问权限。
set "EXIT_CODE=1"
goto :fail_pause

:cd_ok
set "RUN_ROOT=%REPO_DIR%"
if not defined HAS_HASH goto :build_latest

echo [路径] 检测到仓库路径包含 # 字符，使用 subst 盘符映射绕过 Vite 路径限制。
call :do_subst
if errorlevel 1 goto :fail_pause
cd /d "%SUBST_DRIVE%\"
if not errorlevel 1 goto :subst_cd_ok
echo [错误] 无法切换到 subst 盘符目录：%SUBST_DRIVE%\
echo [建议] 手动执行 subst 后从对应盘符进入仓库目录再运行。
set "EXIT_CODE=1"
goto :fail_pause

:subst_cd_ok
set "RUN_ROOT=%SUBST_DRIVE%"
echo [路径] 后续从 %SUBST_DRIVE%\ 执行。

:build_latest
echo.
echo [构建] 每次启动前重新构建最新源码到 out，不使用 dist 打包目录。
where node >nul 2>nul
if errorlevel 1 goto :no_node
where npm >nul 2>nul
if errorlevel 1 goto :no_node

if exist "%RUN_ROOT%\node_modules" goto :deps_ready
echo [依赖] 未找到 node_modules，先执行 npm install。
call npm install
if errorlevel 1 goto :build_fail
if not exist "%RUN_ROOT%\node_modules" goto :build_fail

:deps_ready
cd /d "%RUN_ROOT%\"
if errorlevel 1 goto :build_fail
if defined HAS_HASH call :ensure_verify_config
if defined HAS_HASH if errorlevel 1 goto :fail_pause

echo [1/4] 构建全部插件...
call npm run build:plugins
if errorlevel 1 goto :build_fail

echo [2/4] 生成皮肤预置与共享 SDK 模块...
call npm run build:skin-boot
if errorlevel 1 goto :build_fail
node scripts/build-sdk-modules.mjs
if errorlevel 1 goto :build_fail

echo [3/4] 构建主进程、预加载与渲染层...
if defined HAS_HASH goto :build_electron_hash
call npx electron-vite build
if errorlevel 1 goto :build_fail
goto :build_electron_done

:build_electron_hash
call npx electron-vite build --config .tmp\electron.vite.verify.config.ts
if errorlevel 1 goto :build_fail

:build_electron_done
echo [4/4] 构建插件引导入口...
call npm run build:bootstrap
if errorlevel 1 goto :build_fail

if not exist "%RUN_ROOT%\out\main\index.js" goto :build_fail
if not exist "%RUN_ROOT%\out\renderer\index.html" goto :build_fail
if not exist "%RUN_ROOT%\node_modules\electron\dist\electron.exe" goto :build_fail

:close_existing
echo.
echo [清理] 退出后台仍在运行的 Fiffel 实例，释放单实例锁。
set "FIFFEL_REPO=%REPO_DIR%"
set "FIFFEL_RUN_ROOT=%RUN_ROOT%\"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='SilentlyContinue'; function Test-Target($p){ if($p.Name -ieq 'Fiffel.exe'){ return $true }; if($p.Name -ine 'electron.exe'){ return $false }; $exe=[string]$p.ExecutablePath; $c=[string]$p.CommandLine; foreach($r in @($env:FIFFEL_REPO,$env:FIFFEL_RUN_ROOT)){ if($r -and ($exe.IndexOf($r,[System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or $c.IndexOf($r,[System.StringComparison]::OrdinalIgnoreCase) -ge 0)){ return $true } }; if($c -match '(?i)user-data-dir' -and $c -match '(?i)Fiffel'){ return $true }; return $false }; $all=Get-CimInstance Win32_Process; $ids=@($all | Where-Object { Test-Target $_ } | ForEach-Object { [int]$_.ProcessId }); $parentIds=@($all | Where-Object { $ids -contains [int]$_.ProcessId } | ForEach-Object { [int]$_.ParentProcessId }); $mainIds=@($all | Where-Object { $parentIds -contains [int]$_.ProcessId -and $_.Name -ieq 'electron.exe' } | ForEach-Object { [int]$_.ProcessId }); $ids=@($ids + $mainIds | Select-Object -Unique); for($i=0;$i -lt 3;$i++){ $kids=@($all | Where-Object { $ids -contains [int]$_.ParentProcessId -and $ids -notcontains [int]$_.ProcessId } | ForEach-Object { [int]$_.ProcessId }); if($kids.Count -eq 0){ break }; $ids=@($ids + $kids | Select-Object -Unique) }; if($ids.Count -gt 0){ Stop-Process -Id $ids -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 1500 }; $left=@(Get-CimInstance Win32_Process | Where-Object { Test-Target $_ }); if($left.Count -gt 0){ exit 1 }"
if errorlevel 1 goto :close_fail

set "ELECTRON_EXE=%RUN_ROOT%\node_modules\electron\dist\electron.exe"
echo [启动] 启动最新 out 构建，本窗口随后关闭。
start "" "%ELECTRON_EXE%" .
if errorlevel 1 goto :launch_fail
powershell -NoProfile -Command "Start-Sleep -Seconds 2"
exit /b 0

:no_node
echo [错误] 未找到 node 或 npm 命令。
echo [建议] 安装 Node.js 22 并确认已加入 PATH 后重新运行。
set "EXIT_CODE=1"
goto :fail_pause

:build_fail
echo.
echo [错误] 构建失败，未启动应用，避免旧窗口或旧产物误导。
echo [建议] 查看上方报错信息并修复后，再次双击 start.cmd。
set "EXIT_CODE=1"
goto :fail_pause

:close_fail
echo [错误] 旧版 Fiffel 进程未能完全退出，为避免单实例锁激活旧窗口，本次未启动。
echo [建议] 在系统托盘右键 Fiffel 图标选择退出，或在任务管理器结束 Fiffel.exe / electron.exe 后重试。
set "EXIT_CODE=1"
goto :fail_pause

:launch_fail
echo [错误] Electron 启动失败：%ELECTRON_EXE%
set "EXIT_CODE=1"
goto :fail_pause

:fail_pause
echo.
if not defined EXIT_CODE set "EXIT_CODE=1"
echo [失败] 启动流程中断，退出码 %EXIT_CODE%。请按上方建议处理后重试。
pause
exit /b %EXIT_CODE%

:do_subst
set "SUBST_PS1=%REPO_DIR%\.tmp\ensure-subst.ps1"
set "SUBST_OUT=%REPO_DIR%\.tmp\start-subst-drive.txt"
if not exist "%REPO_DIR%\.tmp" mkdir "%REPO_DIR%\.tmp"
if errorlevel 1 goto :subst_manual
call :ensure_subst_script
if errorlevel 1 goto :subst_manual
set "SUBST_DRIVE="
powershell -NoProfile -ExecutionPolicy Bypass -File "%SUBST_PS1%" "%REPO_DIR%" >"%SUBST_OUT%"
if errorlevel 1 goto :subst_manual
set /p SUBST_DRIVE=<"%SUBST_OUT%"
if exist "%SUBST_OUT%" del /q "%SUBST_OUT%" >nul 2>nul
if not defined SUBST_DRIVE goto :subst_manual
echo [路径] 复用或创建映射 %SUBST_DRIVE%\ 到 %REPO_DIR%
exit /b 0

:subst_manual
echo [错误] 无法自动创建 subst 盘符。
echo [建议] 请手动执行：subst W: "%REPO_DIR%"
echo         完成后从 W: 盘进入仓库目录再运行 start.cmd。
echo         或者把仓库目录改名去掉 # 后直接重新运行。
set "EXIT_CODE=1"
exit /b 1

:ensure_subst_script
if exist "%SUBST_PS1%" del /q "%SUBST_PS1%" >nul 2>nul
>"%SUBST_PS1%" echo param([string]$Target)
>>"%SUBST_PS1%" echo $ErrorActionPreference = 'Stop'
>>"%SUBST_PS1%" echo $q = [char]34
>>"%SUBST_PS1%" echo $sig = '[DllImport(' + $q + 'kernel32.dll' + $q + ', CharSet=CharSet.Unicode, SetLastError=true)] public static extern uint QueryDosDevice(string lpDeviceName, System.Text.StringBuilder lpTargetPath, uint ucchMax);'
>>"%SUBST_PS1%" echo Add-Type -MemberDefinition $sig -Name FiffelDosDevice -Namespace Win32Sub -ErrorAction SilentlyContinue
>>"%SUBST_PS1%" echo $want = '\??\' + $Target.TrimEnd('\')
>>"%SUBST_PS1%" echo $letters = @('W','V','U','T','S','R','Q','P','O','N','M','L','K','J','I','H','G','F','E')
>>"%SUBST_PS1%" echo $used = @((Get-PSDrive -PSProvider FileSystem).Name)
>>"%SUBST_PS1%" echo function Get-SubstTarget([string]$letter) {
>>"%SUBST_PS1%" echo   $sb = New-Object System.Text.StringBuilder 1024
>>"%SUBST_PS1%" echo   $n = [Win32Sub.FiffelDosDevice]::QueryDosDevice($letter + ':', $sb, 1024)
>>"%SUBST_PS1%" echo   if ($n -eq 0) { return '' }
>>"%SUBST_PS1%" echo   return $sb.ToString()
>>"%SUBST_PS1%" echo }
>>"%SUBST_PS1%" echo $pick = $null
>>"%SUBST_PS1%" echo foreach ($c in $letters) {
>>"%SUBST_PS1%" echo   $cur = Get-SubstTarget $c
>>"%SUBST_PS1%" echo   if ($cur -and ($cur.TrimEnd('\') -ieq $want)) { $pick = $c + ':'; break }
>>"%SUBST_PS1%" echo }
>>"%SUBST_PS1%" echo if (-not $pick) {
>>"%SUBST_PS1%" echo   foreach ($c in $letters) {
>>"%SUBST_PS1%" echo     $cur = Get-SubstTarget $c
>>"%SUBST_PS1%" echo     if (-not $cur -and ($used -notcontains $c)) { $pick = $c + ':'; break }
>>"%SUBST_PS1%" echo   }
>>"%SUBST_PS1%" echo }
>>"%SUBST_PS1%" echo if (-not $pick) { exit 2 }
>>"%SUBST_PS1%" echo if (-not (Get-SubstTarget ($pick.Substring(0, 1)))) {
>>"%SUBST_PS1%" echo   subst $pick $Target ^| Out-Null
>>"%SUBST_PS1%" echo   if ($LASTEXITCODE -ne 0) { exit 3 }
>>"%SUBST_PS1%" echo }
>>"%SUBST_PS1%" echo Write-Output $pick
if exist "%SUBST_PS1%" exit /b 0
exit /b 1

:ensure_verify_config
set "VERIFY_CFG=%RUN_ROOT%\.tmp\electron.vite.verify.config.ts"
if exist "%VERIFY_CFG%" goto :evc_exists
if exist "%RUN_ROOT%\.tmp" goto :evc_tmp_ok
mkdir "%RUN_ROOT%\.tmp"
if errorlevel 1 goto :evc_fail

:evc_tmp_ok
echo [配置] 生成 .tmp\electron.vite.verify.config.ts（开启 preserveSymlinks）。
>"%VERIFY_CFG%" echo // start.cmd 生成：三个入口开启 preserveSymlinks
>>"%VERIFY_CFG%" echo import base from '../electron.vite.config'
>>"%VERIFY_CFG%" echo.
>>"%VERIFY_CFG%" echo type Entry = Record^<string, unknown^>
>>"%VERIFY_CFG%" echo.
>>"%VERIFY_CFG%" echo function withPreserveSymlinks(entry: Entry ^| undefined): Entry {
>>"%VERIFY_CFG%" echo   const current = (entry ?? {}) as Entry
>>"%VERIFY_CFG%" echo   const resolve = (current.resolve ?? {}) as Entry
>>"%VERIFY_CFG%" echo   return { ...current, resolve: { ...resolve, preserveSymlinks: true } }
>>"%VERIFY_CFG%" echo }
>>"%VERIFY_CFG%" echo.
>>"%VERIFY_CFG%" echo const config = base as unknown as Record^<string, Entry^>
>>"%VERIFY_CFG%" echo.
>>"%VERIFY_CFG%" echo export default {
>>"%VERIFY_CFG%" echo   ...config,
>>"%VERIFY_CFG%" echo   main: withPreserveSymlinks(config.main),
>>"%VERIFY_CFG%" echo   preload: withPreserveSymlinks(config.preload),
>>"%VERIFY_CFG%" echo   renderer: withPreserveSymlinks(config.renderer)
>>"%VERIFY_CFG%" echo }
if exist "%VERIFY_CFG%" goto :evc_ok
goto :evc_fail

:evc_exists
echo [配置] 复用已有 .tmp\electron.vite.verify.config.ts

:evc_ok
exit /b 0

:evc_fail
echo [错误] 无法写入校验配置：%VERIFY_CFG%
echo [建议] 检查 .tmp 目录是否可写，或手动创建该文件后重试。
set "EXIT_CODE=1"
exit /b 1
