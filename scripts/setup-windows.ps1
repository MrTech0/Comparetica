#requires -Version 5.1

<#
.SYNOPSIS
    Comparetica - Instalación y configuración automatizada del entorno de desarrollo en Windows.

.DESCRIPTION
    Este script prepara una máquina Windows desde cero para el desarrollo de Comparetica (Tauri v2 + Rust + Node.js):
      - Eleva privilegios automáticamente conservando el directorio de trabajo actual.
      - Comprueba la disponibilidad de Windows Package Manager (winget).
      - Instala o asegura Git, Node.js LTS, pnpm y Microsoft Edge WebView2 Runtime mediante winget.
      - Instala o completa Visual Studio Build Tools con C++ (MSVC / VCTools) y el SDK de Windows.
      - Instala y configura Rustup con la toolchain stable-x86_64-pc-windows-msvc de forma desatendida.
      - Refresca el PATH en memoria expandiendo variables de entorno (%USERPROFILE%).
      - Configura las dependencias del proyecto (pnpm install) y los hooks de Git (.githooks).
      - Muestra el diagnóstico de herramientas instaladas e instrucciones para arrancar en modo DEV.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
#>

[CmdletBinding()]
param(
    [switch]$SkipRepoInstall,
    [switch]$NonInteractive
)

$ErrorActionPreference = "Stop"

# El archivo se guarda en UTF-8 con BOM para que Windows PowerShell 5.1 lea los acentos.
# La consola y la comunicación con programas externos también deben usar UTF-8.
$utf8Encoding = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = $utf8Encoding
[Console]::OutputEncoding = $utf8Encoding
$OutputEncoding = $utf8Encoding
$script:VsRestartRequired = $false

# --------------------------------------------------
# Funciones auxiliares de formato y salida
# --------------------------------------------------

function Write-Step {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host ""
    Write-Host "==================================================" -ForegroundColor Cyan
    Write-Host " $Message" -ForegroundColor Cyan
    Write-Host "==================================================" -ForegroundColor Cyan
}

function Write-Info {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor Gray
}

function Write-Success {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "[OK] $Message" -ForegroundColor Green
}

function Write-Warn {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "[AVISO] $Message" -ForegroundColor Yellow
}

function Write-Err {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "[ERROR] $Message" -ForegroundColor Red
}

function Test-Command {
    param([Parameter(Mandatory = $true)][string]$Command)
    return $null -ne (Get-Command $Command -ErrorAction SilentlyContinue)
}

function Refresh-Path {
    $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $combined = [Environment]::ExpandEnvironmentVariables("$machinePath;$userPath")

    # Asegurar rutas comunes de herramientas de desarrollo
    $extraPaths = @(
        "$env:USERPROFILE\.cargo\bin",
        "$env:LOCALAPPDATA\pnpm",
        "$env:APPDATA\npm",
        "$env:ProgramFiles\Git\cmd",
        "$env:ProgramFiles\nodejs"
    )

    $currentList = $combined -split ';' | Where-Object { [string]::IsNullOrWhiteSpace($_) -eq $false }
    foreach ($extra in $extraPaths) {
        if ((Test-Path $extra) -and ($currentList -notcontains $extra)) {
            $combined += ";$extra"
        }
    }

    $env:Path = $combined
}

function Install-WithWinget {
    param(
        [Parameter(Mandatory = $true)][string]$Id,
        [Parameter(Mandatory = $true)][string]$Name,
        [string]$CommandCheck = "",
        [string]$Override = ""
    )

    # 1. Comprobación rápida en PATH para evitar esperas innecesarias
    if ($CommandCheck -and (Test-Command $CommandCheck)) {
        Write-Success "$Name ya está disponible en PATH ($CommandCheck)."
        return
    }

    Write-Host "Comprobando $Name mediante winget..." -ForegroundColor Yellow

    $installed = winget list --id $Id --accept-source-agreements 2>$null
    if ($LASTEXITCODE -eq 0 -and ($installed -join "`n") -match [regex]::Escape($Id)) {
        Write-Success "$Name ya está instalado según winget."
        return
    }

    # WebView2 Runtime en Windows también puede estar provisto y registrado bajo Microsoft.Edge
    if ($Id -eq "Microsoft.EdgeWebView2Runtime") {
        $edgeInstalled = winget list --id "Microsoft.Edge" --accept-source-agreements 2>$null
        if ($LASTEXITCODE -eq 0 -and ($edgeInstalled -join "`n") -match "Microsoft\.Edge") {
            Write-Success "$Name ya está disponible a través de Microsoft Edge según winget."
            return
        }
    }

    Write-Host "Instalando $Name mediante winget..." -ForegroundColor Yellow

    $wingetArgs = @(
        "install",
        "--id", $Id,
        "--exact",
        "--source", "winget",
        "--accept-source-agreements",
        "--accept-package-agreements",
        "--disable-interactivity"
    )

    if ($Override) {
        $wingetArgs += @("--override", $Override)
    }

    & winget @wingetArgs

    if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) {
        throw "No se pudo instalar $Name mediante winget (Código de salida: $LASTEXITCODE)."
    }

    Write-Success "$Name instalado correctamente."
}

function Get-VsInstallation {
    param([switch]$RequireCpp)

    $vswherePath = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    if (-not (Test-Path -LiteralPath $vswherePath)) { return $null }

    $vswhereArgs = @('-latest', '-products', '*', '-format', 'json', '-utf8')
    if ($RequireCpp) {
        # vswhere 3.1.1+ admite comodines para detectar cualquier SDK de Windows 10/11.
        $vswhereArgs += @(
            '-requires',
            'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
            'Microsoft.VisualStudio.Component.Windows*SDK.*'
        )
    }

    $result = & $vswherePath @vswhereArgs
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo consultar la instalación de Visual Studio (Código de salida: $LASTEXITCODE)."
    }

    return (($result -join "`n") | ConvertFrom-Json | Select-Object -First 1)
}

function Get-VsMsvcBinPath {
    param([Parameter(Mandatory = $true)][string]$InstallationPath)

    $versionFile = Join-Path $InstallationPath 'VC\Auxiliary\Build\Microsoft.VCToolsVersion.default.txt'
    if (-not (Test-Path -LiteralPath $versionFile)) { return $null }

    $version = (Get-Content -LiteralPath $versionFile -Raw -Encoding UTF8).Trim()
    if (-not $version) { return $null }
    return (Join-Path $InstallationPath "VC\Tools\MSVC\$version\bin\Hostx64\x64")
}

function Test-VsCppInstalled {
    $installation = Get-VsInstallation -RequireCpp
    if (-not $installation) { return $false }

    $binPath = Get-VsMsvcBinPath -InstallationPath $installation.installationPath
    if (-not $binPath) { return $false }

    return ((Test-Path -LiteralPath (Join-Path $binPath 'cl.exe')) -and
        (Test-Path -LiteralPath (Join-Path $binPath 'link.exe')) -and
        ((Test-Path -LiteralPath (Join-Path $installation.installationPath 'Common7\Tools\Launch-VsDevShell.ps1')) -or
            (Test-Path -LiteralPath (Join-Path $installation.installationPath 'Common7\Tools\VsDevCmd.bat'))))
}

function Ensure-VsCppInstalled {
    if (Test-VsCppInstalled) {
        Write-Success "$(Get-VsDisplayName) con C++ (MSVC) y SDK de Windows ya está disponible."
        return
    }

    $installation = Get-VsInstallation
    Write-Info "La descarga de las herramientas de C++ y el SDK de Windows puede tardar unos minutos."

    if ($installation) {
        # winget install no añade componentes a un producto que ya está instalado.
        $installerPath = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\setup.exe"
        if (-not (Test-Path -LiteralPath $installerPath)) {
            throw "No se encontró Visual Studio Installer. Instálalo y vuelve a ejecutar este script."
        }

        $workload = if ($installation.productId -eq 'Microsoft.VisualStudio.Product.BuildTools') {
            'Microsoft.VisualStudio.Workload.VCTools'
        } else {
            'Microsoft.VisualStudio.Workload.NativeDesktop'
        }
        Write-Info "Añadiendo Desarrollo para el escritorio con C++ a $($installation.displayName)..."
        $installerArgs = 'modify --installPath "{0}" --channelId "{1}" --add {2} --includeRecommended --passive --norestart' -f `
            $installation.installationPath, $installation.channelId, $workload
        $process = Start-Process -FilePath $installerPath -ArgumentList $installerArgs `
            -Wait -PassThru -WindowStyle Hidden
        $exitCode = $process.ExitCode
    } else {
        Write-Info "Instalando Visual Studio Build Tools con Desarrollo para el escritorio con C++..."
        $overrideArgs = '--wait --passive --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended'
        & winget install --id Microsoft.VisualStudio.BuildTools --exact --source winget `
            --accept-source-agreements --accept-package-agreements --override $overrideArgs
        $exitCode = $LASTEXITCODE
    }

    if ($exitCode -notin @(0, 3010)) {
        throw "No se pudo instalar/configurar C++ en Visual Studio (Código de salida: $exitCode)."
    }
    if ($exitCode -eq 3010) {
        $script:VsRestartRequired = $true
        Write-Warn "Visual Studio solicita reiniciar Windows para completar la instalación."
    }

    if (-not (Test-VsCppInstalled)) {
        throw "Faltan cl.exe, link.exe o el SDK de Windows. Revisa Desarrollo para el escritorio con C++ en Visual Studio Installer; si se solicitó un reinicio, reinicia y vuelve a ejecutar este script."
    }

    Write-Success "Herramientas de C++ (MSVC) y SDK de Windows comprobados correctamente."
}

function Initialize-VsCppEnvironment {
    $installation = Get-VsInstallation -RequireCpp
    if (-not $installation) { throw "No se encontró una instalación de Visual Studio con MSVC y SDK de Windows." }

    $devShell = Join-Path $installation.installationPath 'Common7\Tools\Launch-VsDevShell.ps1'
    $launcher = if (Test-Path -LiteralPath $devShell) { Get-Command $devShell } else { $null }
    if ($launcher -and $launcher.Parameters.ContainsKey('Arch') -and $launcher.Parameters.ContainsKey('HostArch')) {
        & $devShell -SkipAutomaticLocation -Arch amd64 -HostArch amd64 | Out-Null
    } else {
        # Visual Studio anterior a 2022 17.1 no admite -Arch/-HostArch en PowerShell.
        # Importar el entorno de VsDevCmd conserva también INCLUDE y LIB para Rust.
        $devCmd = Join-Path $installation.installationPath 'Common7\Tools\VsDevCmd.bat'
        if (-not (Test-Path -LiteralPath $devCmd)) { throw "No se encontró el inicializador del entorno de MSVC." }
        $cmdLine = 'call "{0}" -no_logo -arch=amd64 -host_arch=amd64 >nul && set' -f $devCmd
        $environment = & $env:ComSpec /d /s /c $cmdLine
        if ($LASTEXITCODE -ne 0) { throw "No se pudo activar el entorno de MSVC (Código de salida: $LASTEXITCODE)." }
        foreach ($line in $environment) {
            if ($line -match '^([^=]+)=(.*)$') {
                [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
            }
        }
    }

    $binPath = Get-VsMsvcBinPath -InstallationPath $installation.installationPath
    foreach ($tool in @('cl.exe', 'link.exe')) {
        $command = Get-Command $tool -CommandType Application -ErrorAction SilentlyContinue
        if (-not $command -or $command.Source -ne (Join-Path $binPath $tool)) {
            throw "No se pudo activar $tool de MSVC en esta sesión. Abre Developer PowerShell y vuelve a ejecutar este script."
        }
        Write-Success "$tool disponible: $($command.Source)"
    }
}

function Get-VsDisplayName {
    $installation = Get-VsInstallation -RequireCpp
    if (-not $installation) { $installation = Get-VsInstallation }
    if ($installation) { return $installation.displayName }
    return "Visual Studio"
}

# --------------------------------------------------
# 1. Comprobación y auto-elevación de privilegios
# --------------------------------------------------

Write-Step "Comprobando permisos de Administrador"

$currentIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($currentIdentity)
$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Warn "Se requieren privilegios de administrador para instalar paquetes del sistema."
    Write-Warn "Relanzando el script con elevación (UAC) conservando la carpeta actual..."

    $currentDir = (Get-Location).Path
    $arguments = "-ExecutionPolicy Bypass -NoProfile -File `"$PSCommandPath`""
    if ($SkipRepoInstall) { $arguments += " -SkipRepoInstall" }
    if ($NonInteractive) { $arguments += " -NonInteractive" }

    Start-Process `
        -FilePath "powershell.exe" `
        -ArgumentList $arguments `
        -WorkingDirectory $currentDir `
        -Verb RunAs

    exit
}

Write-Success "Ejecutando con privilegios de Administrador."

# --------------------------------------------------
# 2. Comprobación de winget
# --------------------------------------------------

Write-Step "Comprobando Windows Package Manager (winget)"

if (-not (Test-Command "winget")) {
    throw @"
winget no está disponible en este equipo.

Por favor, instala o actualiza 'App Installer' desde Microsoft Store:
  https://aka.ms/getwinget
y vuelve a ejecutar este script.
"@
}

Write-Success "winget está disponible y listo para su uso."

# --------------------------------------------------
# 3. Herramientas base: Git, Node.js LTS, pnpm
# --------------------------------------------------

Write-Step "Herramientas de Control de Versiones y JavaScript"

Install-WithWinget `
    -Id "Git.Git" `
    -Name "Git" `
    -CommandCheck "git"

Install-WithWinget `
    -Id "OpenJS.NodeJS.LTS" `
    -Name "Node.js LTS" `
    -CommandCheck "node"

Refresh-Path

Install-WithWinget `
    -Id "pnpm.pnpm" `
    -Name "pnpm" `
    -CommandCheck "pnpm"

Refresh-Path

# --------------------------------------------------
# 4. Microsoft Edge WebView2 Runtime
# --------------------------------------------------

Write-Step "Microsoft Edge WebView2 Runtime (Motor UI de Tauri)"

Install-WithWinget `
    -Id "Microsoft.EdgeWebView2Runtime" `
    -Name "Microsoft Edge WebView2 Runtime"

# --------------------------------------------------
# 5. Visual Studio Build Tools + C++ (MSVC)
# --------------------------------------------------

Write-Step "Visual Studio Build Tools + C++ (MSVC)"

Ensure-VsCppInstalled

# --------------------------------------------------
# 6. Rustup + Toolchain MSVC
# --------------------------------------------------

Write-Step "Rust (Rustup y toolchain stable-msvc)"

if (Test-Command "rustup") {
    Write-Success "rustup ya está instalado."
}
else {
    Write-Host "Instalando Rustup mediante winget de forma desatendida..." -ForegroundColor Yellow
    Install-WithWinget `
        -Id "Rustlang.Rustup" `
        -Name "Rustup" `
        -Override "-y --default-toolchain stable-msvc"

    Refresh-Path
}

if (-not (Test-Command "rustup")) {
    $cargoBin = "$env:USERPROFILE\.cargo\bin"
    if (Test-Path "$cargoBin\rustup.exe") {
        $env:Path = "$cargoBin;$env:Path"
    }
}

if (-not (Test-Command "rustup")) {
    throw @"
rustup se instaló pero no se encuentra en el PATH de la sesión actual.
Por favor, abre una nueva ventana de PowerShell y vuelve a ejecutar:
  .\scripts\setup-windows.ps1
"@
}

Write-Host "Asegurando toolchain stable-msvc por defecto..." -ForegroundColor Yellow
& rustup default stable-msvc

if ($LASTEXITCODE -ne 0) {
    throw "No se pudo configurar la toolchain stable-msvc en rustup."
}

Write-Success "Toolchain stable-msvc configurada correctamente."

Refresh-Path

# Activar MSVC después del último refresco de PATH para conservar cl.exe, link.exe,
# INCLUDE y LIB durante la instalación y la compilación del proyecto.
Initialize-VsCppEnvironment

# --------------------------------------------------
# 7. Inicialización del repositorio Comparetica
# --------------------------------------------------

Write-Step "Inicialización del repositorio Comparetica"

$repoRoot = $PSScriptRoot
if (Test-Path "$repoRoot\..\package.json") {
    $repoRoot = (Resolve-Path "$repoRoot\..").Path
}

$isComparetica = (Test-Path "$repoRoot\package.json") -and `
    ((Get-Content "$repoRoot\package.json" -Raw -Encoding UTF8 -ErrorAction SilentlyContinue) -match '"name":\s*"comparetica"')

if ($isComparetica -and -not $SkipRepoInstall) {
    Write-Info "Repositorio Comparetica detectado en: $repoRoot"

    Push-Location $repoRoot
    try {
        if (Test-Command "pnpm") {
            Write-Host "Instalando dependencias npm con pnpm..." -ForegroundColor Yellow
            & pnpm install
            if ($LASTEXITCODE -eq 0) {
                Write-Success "Dependencias de Node.js instaladas correctamente."
            } else {
                throw "pnpm install finalizó con código: $LASTEXITCODE. Revisa el error anterior y vuelve a ejecutar este script."
            }

            Write-Host "Configurando Git hooks locales (.githooks)..." -ForegroundColor Yellow
            & git config core.hooksPath .githooks
            Write-Success "Git hooks (.githooks) configurados."
        }
        else {
            throw "pnpm no estuvo disponible para instalar dependencias del repositorio."
        }
    }
    finally {
        Pop-Location
    }
}
else {
    Write-Info "Omitiendo instalación de dependencias del repositorio."
}

# --------------------------------------------------
# 8. Diagnóstico del entorno
# --------------------------------------------------

Write-Step "Diagnóstico y comprobación del entorno"

Write-Host ""
Write-Host "Git:" -ForegroundColor Yellow
if (Test-Command "git") { & git --version } else { Write-Err "Git no encontrado." }

Write-Host ""
Write-Host "Node.js:" -ForegroundColor Yellow
if (Test-Command "node") { & node --version } else { Write-Err "Node.js no encontrado." }

Write-Host ""
Write-Host "pnpm:" -ForegroundColor Yellow
if (Test-Command "pnpm") { & pnpm --version } else { Write-Err "pnpm no encontrado." }

Write-Host ""
Write-Host "Rust (rustc):" -ForegroundColor Yellow
if (Test-Command "rustc") { 
    & rustc --version
    & rustc -vV | Select-String "host:"
} else { 
    Write-Err "rustc no encontrado." 
}

Write-Host ""
Write-Host "Cargo:" -ForegroundColor Yellow
if (Test-Command "cargo") { & cargo --version } else { Write-Err "cargo no encontrado." }

Write-Host ""
Write-Host "Compilador C++ MSVC (cl.exe):" -ForegroundColor Yellow
$cl = Get-Command "cl.exe" -ErrorAction SilentlyContinue
if ($cl) {
    Write-Success $cl.Source
} else {
    throw "cl.exe no está disponible después de activar el entorno de MSVC."
}

Write-Host ""
Write-Host "Enlazador MSVC (link.exe):" -ForegroundColor Yellow
$link = Get-Command "link.exe" -ErrorAction SilentlyContinue
if ($link) {
    Write-Success $link.Source
} else {
    throw "link.exe no está disponible después de activar el entorno de MSVC."
}

# --------------------------------------------------
# 9. Instrucciones finales
# --------------------------------------------------

$vsDisplayName = Get-VsDisplayName

Write-Step "¡Configuración del entorno completada!"

Write-Host @"

El entorno de desarrollo para Comparetica está listo para programar.

COMANDOS PARA DESARROLLO EN COMPARETICA:
  Desde la carpeta del proyecto puedes ejecutar:

    pnpm run tauri dev     -> Inicia la aplicación en modo desarrollo (Hot-Reload)
    pnpm test              -> Ejecuta la suite de pruebas unitarias

NOTA PARA VISUAL STUDIO:
  Si necesitas trabajar directamente con las herramientas de línea de comandos de C++,
  puedes abrir desde el menú Inicio:
    'Developer PowerShell for $vsDisplayName'

"@ -ForegroundColor Green

if ($script:VsRestartRequired) {
    Write-Warn "Reinicia Windows antes de compilar Comparetica para completar la instalación de Visual Studio."
}
