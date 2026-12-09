@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title Botlar V1 - Docker Kurulum ve Yonetim

set "IMAGE=ghcr.io/gurolsarioglu/botlar-v1:latest"
set "CONTAINER=botlar-v1"
set "VOLUME=botlar-veri"
set "PORT=3200"
set "BIND=127.0.0.1"
set "GHCR_USER=gurolsarioglu"
set "URL=http://localhost:%PORT%/terminal.html"
set "DOCKER_EXE=docker"
set "DOCKER_DESKTOP=%ProgramFiles%\Docker\Docker\Docker Desktop.exe"

:MENU
cls
echo ====================================================================
echo   BOTLAR V1 - WINDOWS DOCKER KURULUM VE YONETIM ARACI
echo ====================================================================
echo.
call :SHOW_STATUS
echo.
echo   [1] Kur / Guncelle ve Baslat  ^(onerilen - veriler silinmez^)
echo   [2] Sifir PC: WSL 2 ve Docker Desktop Kur  ^(Yonetici gerekir^)
echo   [3] Terminali Tarayicida Ac  ^(%URL%^)
echo   [4] Durum ve Son Loglari Goster
echo   [5] Baslat  ^(mevcut surumle^)
echo   [6] Durdur
echo   [7] GHCR Girisi Yap  ^(paket private ise token ile^)
echo   [0] Cikis
echo.
set "SECIM="
set /p "SECIM=Seciminiz [1]: "
if not defined SECIM set "SECIM=1"

if "%SECIM%"=="1" goto :INSTALL_UPDATE
if "%SECIM%"=="2" goto :SETUP_WINDOWS
if "%SECIM%"=="3" goto :OPEN_BROWSER
if "%SECIM%"=="4" goto :LOGS
if "%SECIM%"=="5" goto :START_ONLY
if "%SECIM%"=="6" goto :STOP_ONLY
if "%SECIM%"=="7" goto :GHCR_LOGIN
if "%SECIM%"=="0" exit /b 0
echo.
echo Gecersiz secim: %SECIM%
timeout /t 2 >nul
goto :MENU

:SHOW_STATUS
call :FIND_DOCKER
if errorlevel 1 (
    echo   Durum : Docker kurulu degil. Once [2] ile kurulum yapin.
    exit /b 0
)
"%DOCKER_EXE%" info >nul 2>&1
if errorlevel 1 (
    echo   Durum : Docker kurulu ama calismiyor ^(Docker Desktop kapali^).
    exit /b 0
)
set "C_STATE="
for /f "usebackq delims=" %%S in (`"%DOCKER_EXE%" inspect -f "{{.State.Status}}" %CONTAINER% 2^>nul`) do set "C_STATE=%%S"
if not defined C_STATE (
    echo   Durum : Docker hazir ^| Botlar V1 henuz kurulmadi.
    exit /b 0
)
if /i "%C_STATE%"=="running" (
    set "VER_TXT="
    for /f "usebackq delims=" %%V in (`curl.exe -fsS --max-time 2 "http://127.0.0.1:%PORT%/api/version" 2^>nul`) do set "VER_TXT=%%V"
    if defined VER_TXT (
        echo   Durum : CALISIYOR ^| %URL%
        echo   Surum : !VER_TXT!
    ) else (
        echo   Durum : Konteyner basliyor ^(veritabani/servisler hazirlaniyor^)...
    )
) else (
    echo   Durum : DURDU ^(%C_STATE%^) ^| Baslatmak icin [5], guncellemek icin [1].
)
exit /b 0

:FIND_DOCKER
where docker >nul 2>&1
if not errorlevel 1 (
    set "DOCKER_EXE=docker"
    exit /b 0
)
if exist "%ProgramFiles%\Docker\Docker\resources\bin\docker.exe" (
    set "DOCKER_EXE=%ProgramFiles%\Docker\Docker\resources\bin\docker.exe"
    exit /b 0
)
exit /b 1

:ENSURE_DOCKER_RUNNING
call :FIND_DOCKER
if errorlevel 1 (
    echo.
    echo [HATA] Bu bilgisayarda Docker kurulu degil.
    echo Menuden [2] secenegi ile WSL 2 ve Docker Desktop kurabilirsiniz.
    echo.
    exit /b 1
)
"%DOCKER_EXE%" info >nul 2>&1
if not errorlevel 1 exit /b 0

echo.
echo Docker Desktop kapali gorunuyor. Baslatiliyor...
if exist "%DOCKER_DESKTOP%" (
    start "" "%DOCKER_DESKTOP%"
) else (
    echo [HATA] Docker Desktop bulunamadi. Lutfen elle acip tekrar deneyin.
    exit /b 1
)
echo Docker motorunun hazir olmasi bekleniyor ^(en fazla 90 sn^)...
set /a WAIT_SEC=0
:WAIT_DOCKER_LOOP
timeout /t 3 >nul
"%DOCKER_EXE%" info >nul 2>&1
if not errorlevel 1 (
    echo Docker motoru hazir.
    exit /b 0
)
set /a WAIT_SEC+=3
if !WAIT_SEC! GEQ 90 (
    echo [HATA] Docker 90 saniyede hazir olmadi.
    echo Docker Desktop ekraninda "Engine running" yesil olduktan sonra tekrar deneyin.
    exit /b 1
)
goto :WAIT_DOCKER_LOOP

:INSTALL_UPDATE
cls
echo ====================================================================
echo   [1] BOTLAR V1 KURULUM / GUNCELLEME
echo ====================================================================
call :ENSURE_DOCKER_RUNNING
if errorlevel 1 (
    pause
    goto :MENU
)

echo.
echo [1/3] En guncel imaj indiriliyor: %IMAGE%
"%DOCKER_EXE%" pull %IMAGE%
if errorlevel 1 (
    echo.
    echo [HATA] Imaj indirilemedi.
    echo Paket GitHub'da "Private" ise once [7] secenegi ile GHCR girisi yapin
    echo veya GitHub Packages ayarlarindan paketi "Public" yapin.
    echo.
    pause
    goto :MENU
)

echo.
echo [2/3] Eski konteyner varsa yenileniyor ^(veriler "%VOLUME%" icinde korunur^)...
"%DOCKER_EXE%" inspect %CONTAINER% >nul 2>&1
if not errorlevel 1 (
    "%DOCKER_EXE%" stop %CONTAINER% >nul 2>&1
    "%DOCKER_EXE%" rm %CONTAINER% >nul 2>&1
)

echo.
echo [3/3] Botlar V1 konteyneri baslatiliyor...
"%DOCKER_EXE%" run -d --name %CONTAINER% --restart unless-stopped -p %BIND%:%PORT%:3200 -v %VOLUME%:/data %IMAGE%
if errorlevel 1 (
    echo.
    echo [HATA] Konteyner baslatilamadi. Port %PORT% baska bir uygulama tarafindan kullaniliyor olabilir.
    echo.
    pause
    goto :MENU
)

call :WAIT_HTTP
pause
goto :MENU

:WAIT_HTTP
echo.
echo Servislerin hazir olmasi bekleniyor ^(ilk acilista 10-20 sn surebilir^)...
set /a HTTP_SEC=0
:WAIT_HTTP_LOOP
curl.exe -fsS --max-time 2 "http://127.0.0.1:%PORT%/api/version" >nul 2>&1
if not errorlevel 1 (
    echo.
    echo [TAMAM] Botlar V1 hazir^! Tarayici aciliyor: %URL%
    start "" "%URL%"
    exit /b 0
)
timeout /t 2 >nul
set /a HTTP_SEC+=2
if !HTTP_SEC! GEQ 60 (
    echo.
    echo [UYARI] Konteyner baslatildi ama 60 sn icinde HTTP yaniti gelmedi.
    echo Menuden [4] ile loglari kontrol edebilirsiniz.
    exit /b 1
)
goto :WAIT_HTTP_LOOP

:SETUP_WINDOWS
cls
echo ====================================================================
echo   [2] SIFIR WINDOWS PC: WSL 2 VE DOCKER DESKTOP KURULUMU
echo ====================================================================
echo.
net session >nul 2>&1
if errorlevel 1 (
    echo [UYARI] Bu islem yonetici izni gerektirir.
    echo Bu dosyaya sag tiklayip "Yonetici olarak calistir" secin,
    echo ardindan menuden tekrar [2] tusuna basin.
    echo.
    pause
    goto :MENU
)

echo [1/2] WSL 2 altyapisi kuruluyor / guncelleniyor...
wsl --install --no-distribution
echo.
echo [2/2] Docker Desktop kuruluyor ^(winget^)...
where winget >nul 2>&1
if errorlevel 1 (
    echo [UYARI] winget bulunamadi. Docker Desktop indirme sayfasi aciliyor...
    start "" "https://www.docker.com/products/docker-desktop/"
) else (
    winget install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements
)
echo.
echo ====================================================================
echo   SONRAKI ADIMLAR:
echo   1. Bilgisayari YENIDEN BASLATIN.
echo   2. Acildiktan sonra Docker Desktop'i acin ^("Continue without signing in"^).
echo   3. Bu dosyayi tekrar acip [1] secenegi ile Botlar V1'i baslatin.
echo ====================================================================
echo.
pause
goto :MENU

:OPEN_BROWSER
start "" "%URL%"
goto :MENU

:LOGS
cls
echo ====================================================================
echo   [4] DURUM VE SON LOGLAR
echo ====================================================================
call :FIND_DOCKER
if errorlevel 1 (
    echo Docker kurulu degil.
    pause
    goto :MENU
)
echo --- Konteyner ---
"%DOCKER_EXE%" ps -a --filter "name=^/%CONTAINER%$"
echo.
echo --- Son 40 Log Satiri ---
"%DOCKER_EXE%" logs --tail 40 %CONTAINER% 2>&1
echo.
pause
goto :MENU

:START_ONLY
cls
echo ====================================================================
echo   [5] BOTLAR V1 BASLAT
echo ====================================================================
call :ENSURE_DOCKER_RUNNING
if errorlevel 1 (
    pause
    goto :MENU
)
"%DOCKER_EXE%" start %CONTAINER%
if errorlevel 1 (
    echo.
    echo [HATA] Konteyner bulunamadi. Ilk kurulum icin [1] secin.
    pause
    goto :MENU
)
call :WAIT_HTTP
pause
goto :MENU

:STOP_ONLY
cls
echo ====================================================================
echo   [6] BOTLAR V1 DURDUR
echo ====================================================================
call :FIND_DOCKER
if errorlevel 1 (
    echo Docker kurulu degil.
    pause
    goto :MENU
)
"%DOCKER_EXE%" stop %CONTAINER%
echo.
echo Botlar V1 durduruldu. Verileriniz "%VOLUME%" icinde guvende.
echo.
pause
goto :MENU

:GHCR_LOGIN
cls
echo ====================================================================
echo   [7] GHCR GIRISI ^(OZEL PAKET ISE^)
echo ====================================================================
call :ENSURE_DOCKER_RUNNING
if errorlevel 1 (
    pause
    goto :MENU
)
echo.
echo Kullanici adi: %GHCR_USER%
echo Password soruldugunda GitHub Personal Access Token ^(read:packages^) yapistirin.
echo.
"%DOCKER_EXE%" login ghcr.io -u %GHCR_USER%
echo.
pause
goto :MENU
