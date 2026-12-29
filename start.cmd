@echo off
chcp 65001 >nul
setlocal
rem Fiffel 启动脚本：按版本与新鲜度选择 dist、out 或开发模式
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
if not defined HAS_HASH goto :detect_sources

echo [路径] 检测到仓库路径包含 # 字符，尝试用 subst 映射到空闲盘符。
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
call :ensure_verify_config
if errorlevel 1 goto :fail_pause

:detect_sources
set "DIST_DIR_NAME="
set "DIST_EXE="
set "DIST_EXISTS="
set "OUT_EXISTS="
set "PKG_VERSION="
set "DIST_VERSION="
set "VERSION_MATCH="
set "TIME_FRESH="
call :read_versions
if not defined PKG_VERSION set "PKG_VERSION=未知"
if not defined DIST_VERSION set "DIST_VERSION=未知"
if defined DIST_DIR_NAME set "DIST_EXE=%RUN_ROOT%\dist\%DIST_DIR_NAME%\Fiffel.exe"
if "%DIST_EXISTS%"=="1" goto :has_dist
if "%OUT_EXISTS%"=="1" goto :run_out
goto :dev_mode

:has_dist
if "%VERSION_MATCH%"=="1" if "%TIME_FRESH%"=="1" goto :start_dist_fresh
if not "%OUT_EXISTS%"=="1" goto :stale_dist_fallback
echo [提示] dist 打包版不是最新（dist 版本 %DIST_VERSION%，源码版本 %PKG_VERSION%）。
echo [提示] 改为启动 out 构建产物；需要最新打包版可执行 node scripts/build-exe.mjs。
goto :run_out

:start_dist_fresh
echo [启动] 启动来源：dist 打包版（版本 %DIST_VERSION%）。
goto :launch_dist

:stale_dist_fallback
echo [提示] dist 打包版不是最新（dist 版本 %DIST_VERSION%，源码版本 %PKG_VERSION%），
echo        但也未找到 out\main\index.js，只能回落到 dist。
echo [提示] 可先执行 npm run build 或 node scripts/build-exe.mjs 更新后再运行。
echo [启动] 启动来源：dist 打包版（旧版本 %DIST_VERSION%）。
goto :launch_dist

:launch_dist
echo [启动] 发现已打包程序：%DIST_EXE%
echo [启动] 正在启动，本窗口随后关闭。
start "" "%DIST_EXE%"
if not errorlevel 1 exit /b 0
echo [错误] 启动已打包程序失败：%DIST_EXE%
echo [建议] 确认 dist\Fiffel-版本号 下 exe 与 resources 目录齐全，
echo        或重新执行 node scripts/build-exe.mjs 打包。
set "EXIT_CODE=1"
goto :fail_pause

:run_out
echo [启动] 启动来源：out 构建产物（版本 %PKG_VERSION%）。
echo [启动] 发现 out\main\index.js，使用 npx electron . 运行。
where npx >nul 2>nul
if not errorlevel 1 goto :run_out_go
echo [错误] 未找到 npx 命令，无法用 Electron 运行构建产物。
echo [建议] 安装 Node.js 22 并确认 npx 在 PATH 中，或先打包再运行 dist 下的 exe。
set "EXIT_CODE=1"
goto :fail_pause

:run_out_go
call npx electron .
set "EXIT_CODE=%ERRORLEVEL%"
if "%EXIT_CODE%"=="0" goto :done_pause
echo [错误] npx electron . 退出，退出码 %EXIT_CODE%。
echo [建议] 先执行 npm run build 重新构建，或删除 out 后重新运行本脚本。
goto :fail_pause

:dev_mode
echo [启动] 启动来源：开发模式（版本 %PKG_VERSION%）。
echo.
echo [启动] 未发现可用的打包程序与 out\main\index.js，进入开发模式。
where npm >nul 2>nul
if not errorlevel 1 goto :dev_npm_ok
echo [错误] 未找到 npm 命令，无法安装依赖或启动开发模式。
echo [建议] 安装 Node.js 22 并确认 npm 在 PATH 中，或先执行 npm run build。
set "EXIT_CODE=1"
goto :fail_pause

:dev_npm_ok
if exist "%RUN_ROOT%\node_modules" goto :deps_ok
echo [依赖] 未找到 node_modules，先执行 npm install（首次可能较慢）。
call npm install
if errorlevel 1 goto :err_npm_install
if not exist "%RUN_ROOT%\node_modules" goto :err_npm_install

:deps_ok
if defined HAS_HASH goto :dev_hash
echo [启动] 执行 npm run dev。
call npm run dev
set "EXIT_CODE=%ERRORLEVEL%"
if "%EXIT_CODE%"=="0" goto :done_pause
echo [错误] npm run dev 退出，退出码 %EXIT_CODE%。
echo [建议] 查看上方日志，或先执行 npm run build / npm run typecheck。
goto :fail_pause

:dev_hash
echo [启动] 执行 npm run dev -- --config .tmp/electron.vite.verify.config.ts。
call npm run dev -- --config .tmp/electron.vite.verify.config.ts
set "EXIT_CODE=%ERRORLEVEL%"
if "%EXIT_CODE%"=="0" goto :done_pause
echo [错误] 开发模式退出，退出码 %EXIT_CODE%。
echo [建议] 检查校验配置与 subst 映射 %SUBST_DRIVE% 是否有效，
echo        或把仓库目录改名去掉 # 后重试。
goto :fail_pause

:err_npm_install
echo [错误] npm install 失败，依赖未安装完成。
echo [建议] 检查网络与代理、Node.js 版本（需要 Node 22）后重试，
echo        也可在命令行手动执行 npm install 查看详细报错。
set "EXIT_CODE=1"
goto :fail_pause

:done_pause
echo.
echo [完成] 进程已正常结束。
pause
exit /b 0

:fail_pause
echo.
if not defined EXIT_CODE set "EXIT_CODE=1"
echo [失败] 启动流程中断，退出码 %EXIT_CODE%。请按上方建议处理后重试。
pause
exit /b %EXIT_CODE%

:do_subst
set "SUBST_TARGET=%REPO_DIR%"
set "SUBST_OUT=%REPO_DIR%\.tmp\start-subst-drive.txt"
set "SUBST_DRIVE="
if exist "%REPO_DIR%\.tmp" goto :subst_tmp_ok
mkdir "%REPO_DIR%\.tmp"
if errorlevel 1 goto :subst_manual

:subst_tmp_ok
if exist "%SUBST_OUT%" del /q "%SUBST_OUT%" >nul 2>nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $t=$env:SUBST_TARGET; $o=$env:SUBST_OUT; $d=$null; foreach($l in (subst)){ if($l -match '^\s*([A-Za-z]):\\: => (.+)$'){ if($Matches[2].Trim() -ieq $t){ $d=$Matches[1].ToUpper()+':'; break } } }; if(-not $d){ $used=(Get-PSDrive -PSProvider FileSystem).Name; foreach($c in @('W','V','U','T','S','R','Q','P','O','N','M','L','K','J','I','H','G','F','E')){ if($used -notcontains $c){ $d=$c+':'; break } } }; if(-not $d){ exit 2 }; $name=$d.Substring(0,1); if(-not (Get-PSDrive -Name $name -ErrorAction SilentlyContinue)){ subst $d $t | Out-Null; if($LASTEXITCODE -ne 0){ exit 3 } }; Set-Content -LiteralPath $o -Value $d -Encoding ASCII"
if errorlevel 1 goto :subst_manual
set /p SUBST_DRIVE=<"%SUBST_OUT%"
del /q "%SUBST_OUT%" >nul 2>nul
if not defined SUBST_DRIVE goto :subst_manual
echo [路径] 已映射 %SUBST_DRIVE%\ 到 %REPO_DIR%
exit /b 0

:subst_manual
if exist "%SUBST_OUT%" del /q "%SUBST_OUT%" >nul 2>nul
echo [错误] 无法自动创建 subst 盘符。
echo [建议] 请手动执行：subst W: "%REPO_DIR%"
echo         完成后从 W: 盘进入仓库目录再运行 start.cmd。
echo         或者把仓库目录改名去掉 # 后直接重新运行。
set "EXIT_CODE=1"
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

:read_versions
if exist "%RUN_ROOT%\out\main\index.js" set "OUT_EXISTS=1"
where node >nul 2>nul
if errorlevel 1 goto :rv_fallback
for /f "usebackq tokens=1,* delims==" %%A in (`node "%RUN_ROOT%\scripts\detect-launch.mjs" --root "%RUN_ROOT%"`) do set "%%A=%%B"
if defined PKG_VERSION goto :rv_done
goto :rv_fallback

:rv_done
exit /b 0

:rv_fallback
echo [提示] 未能读取版本信息，按未知版本处理。
if defined DIST_DIR_NAME goto :rv_fb_done
for /d %%D in ("%RUN_ROOT%\dist\*") do if exist "%%D\Fiffel.exe" if not defined DIST_DIR_NAME set "DIST_DIR_NAME=%%~nxD"
if defined DIST_DIR_NAME set "DIST_EXISTS=1"
set "VERSION_MATCH=0"
if not defined TIME_FRESH set "TIME_FRESH=1"

:rv_fb_done
exit /b 0
