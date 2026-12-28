param([string]$SetupPath, [string]$Scenario)
$ErrorActionPreference = 'Stop'

function Assert-True($Condition, $Message) {
    if (-not $Condition) { throw $Message }
}

$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($SetupPath, [ref]$tokens, [ref]$parseErrors)
Assert-True ($parseErrors.Count -eq 0) 'The setup must parse in Windows PowerShell 5.1.'

# Execute only the encoding assignments and function declarations, never the setup entry point.
foreach ($statement in $ast.EndBlock.Statements) {
    if ($statement -is [System.Management.Automation.Language.FunctionDefinitionAst]) { break }
    if ($statement -is [System.Management.Automation.Language.AssignmentStatementAst]) {
        . ([scriptblock]::Create($statement.Extent.Text))
    }
}
if ($Scenario -eq 'encoding') {
    $bytes = [IO.File]::ReadAllBytes($SetupPath)
    Assert-True ([BitConverter]::ToString($bytes[0..2]) -eq 'EF-BB-BF') 'UTF-8 BOM is required for Windows PowerShell 5.1.'
    $expected = ([string][char]0xA1) + 'Configuraci' + [char]0xF3 + 'n del entorno completada!'
    $messages = $ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.StringConstantExpressionAst] }, $true)
    Assert-True ($messages.Value -contains $expected) 'Windows PowerShell must read accented messages correctly.'
    Assert-True ([Console]::InputEncoding.CodePage -eq 65001) 'Console input must use UTF-8.'
    Assert-True ([Console]::OutputEncoding.CodePage -eq 65001) 'Console output must use UTF-8.'
    Assert-True ($OutputEncoding.CodePage -eq 65001) 'Native program input must use UTF-8.'
    exit 0
}

foreach ($definition in $ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true)) {
    . ([scriptblock]::Create($definition.Extent.Text))
}
Assert-True ($null -ne (Get-Command Ensure-VsCppInstalled -ErrorAction SilentlyContinue)) 'Setup must ensure C++ components even when Build Tools is already installed.'

# Discovery and installers are external system operations. Use real fixture files
# for compiler/linker detection while replacing only those external boundaries.
$fixtureRoot = Join-Path ([IO.Path]::GetTempPath()) ('comparetica-setup-test-' + [guid]::NewGuid().ToString('N'))
$vsRoot = Join-Path $fixtureRoot 'Visual Studio with spaces'
$installerRoot = Join-Path $fixtureRoot 'Microsoft Visual Studio\Installer'
$binRoot = Join-Path $vsRoot 'VC\Tools\MSVC\14.44\bin\Hostx64\x64'
$versionRoot = Join-Path $vsRoot 'VC\Auxiliary\Build'
$shellRoot = Join-Path $vsRoot 'Common7\Tools'
$script:instance = $null
$script:cppRegistered = $false
$script:operations = @()
$script:exitCode = 0
$script:VsRestartRequired = $false
$script:leaveIncomplete = $false

function Add-CppFixture {
    New-Item -ItemType Directory -Path $binRoot, $versionRoot, $shellRoot -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $versionRoot 'Microsoft.VCToolsVersion.default.txt') -Value '14.44' -Encoding ASCII
    Set-Content -LiteralPath (Join-Path $binRoot 'cl.exe') -Value '' -Encoding ASCII
    Set-Content -LiteralPath (Join-Path $binRoot 'link.exe') -Value '' -Encoding ASCII
    $devShell = @'
param([switch]$SkipAutomaticLocation, [string]$Arch, [string]$HostArch)
if (-not $SkipAutomaticLocation -or $Arch -ne 'amd64' -or $HostArch -ne 'amd64') {
    throw 'The developer shell must preserve the directory and target x64.'
}
$env:Path = "$env:COMPARETICA_TEST_MSVC_BIN;$env:Path"
if ($env:COMPARETICA_TEST_FIRST_LINKER) {
    $env:Path = "$env:COMPARETICA_TEST_FIRST_LINKER;$env:Path"
}
'@
    Set-Content -LiteralPath (Join-Path $shellRoot 'Launch-VsDevShell.ps1') -Value $devShell -Encoding ASCII
    $devCmd = @'
@echo off
if not "%*"=="-no_logo -arch=amd64 -host_arch=amd64" (echo Unexpected arguments: [%*] 1>&2 & exit /b 1)
set "PATH=%COMPARETICA_TEST_MSVC_BIN%;%PATH%"
set "LIB=%COMPARETICA_TEST_MSVC_BIN%"
'@
    Set-Content -LiteralPath (Join-Path $shellRoot 'VsDevCmd.bat') -Value ($devCmd -replace '\r?\n', "`r`n") -Encoding ASCII
    $script:cppRegistered = $true
}

function Get-VsInstallation {
    param([switch]$RequireCpp)
    if ($RequireCpp -and -not $script:cppRegistered) { return $null }
    return $script:instance
}

function Start-Process {
    param($FilePath, $ArgumentList, [switch]$Wait, [switch]$PassThru, $WindowStyle, $Verb, $WorkingDirectory)
    Assert-True ($Wait -and $PassThru) 'Setup must wait for the installer exit code.'
    if ($Scenario -eq 'elevation') {
        Assert-True ($Verb -eq 'RunAs') 'Request elevated privileges for the system tools.'
        Assert-True ($WorkingDirectory -eq (Get-Location).Path) 'Keep the original working directory.'
        Assert-True ($ArgumentList -match '-SkipRepoInstall') 'Keep pnpm and Git out of the elevated subprocess.'
        Assert-True ($ArgumentList -match '-NonInteractive') 'Preserve non-interactive mode.'
        Assert-True ($ArgumentList.Contains('"' + $SetupPath + '"')) 'Quote the script path.'
        return [pscustomobject]@{ ExitCode = 3010 }
    }
    Assert-True ($FilePath -eq (Join-Path $installerRoot 'setup.exe')) 'Existing installations must use Visual Studio Installer.'
    $script:operations += 'modify'
    $arguments = $ArgumentList -join ' '
    Assert-True ($arguments -match ('--installPath\s+"' + [regex]::Escape($vsRoot) + '"')) 'Installer paths with spaces must be quoted.'
    Assert-True ($arguments -match '--channelId\s+"?VisualStudio\.18\.Release"?') 'The existing installation channel must be preserved.'
    $workload = if ($Scenario -eq 'ide') { 'NativeDesktop' } else { 'VCTools' }
    Assert-True ($arguments -match ('--add Microsoft.VisualStudio.Workload.' + $workload + '(\s|$)')) 'The correct desktop C++ workload must be added.'
    Assert-True ($arguments -match '--includeRecommended' -and $arguments -match '--norestart') 'Install MSVC and SDK recommendations without rebooting automatically.'
    if ($script:exitCode -in @(0, 3010) -and -not $script:leaveIncomplete) { Add-CppFixture }
    return [pscustomobject]@{ ExitCode = $script:exitCode }
}

function winget {
    $script:operations += 'install'
    $arguments = $args -join ' '
    Assert-True ($arguments -match '--id Microsoft.VisualStudio.BuildTools') 'New installs must request Build Tools.'
    Assert-True ($arguments -match '--add Microsoft.VisualStudio.Workload.VCTools') 'Build Tools requires the VCTools workload.'
    Assert-True ($arguments -match '--includeRecommended') 'New installs must include MSVC and the Windows SDK.'
    $script:instance = [pscustomobject]@{ installationPath = $vsRoot; productId = 'Microsoft.VisualStudio.Product.BuildTools'; displayName = 'Build Tools'; channelId = 'VisualStudio.18.Release' }
    Add-CppFixture
    $global:LASTEXITCODE = 0
}

function pnpm {
    $script:operations += 'pnpm'
    Assert-True (($args[0] -eq 'install') -and ($args -contains '--frozen-lockfile')) 'Install only locked dependencies.'
    Assert-True ($args -contains '--ignore-scripts') 'Do not run package scripts during Windows setup.'
    $global:LASTEXITCODE = if ($Scenario -eq 'repo-pnpm-failed') { 42 } else { 0 }
}

function git {
    $script:operations += 'git'
    Assert-True (($args -join ' ') -eq 'config --local core.hooksPath .githooks') 'Configure only local hooks.'
    $global:LASTEXITCODE = if ($Scenario -eq 'repo-git-failed') { 43 } else { 0 }
}

try {
    New-Item -ItemType Directory -Path $installerRoot -Force | Out-Null
    if ($Scenario -eq 'elevation') {
        $code = Invoke-ElevatedSetup -ScriptPath $SetupPath -NonInteractive
        Assert-True ($code -eq 3010) 'Preserve restart requests from the elevated process.'
        return
    }
    if ($Scenario -like 'repo*') {
        Set-Content -LiteralPath (Join-Path $fixtureRoot 'package.json') -Value '{"name":"comparetica"}' -Encoding ASCII
        if ($Scenario -ne 'repo-no-git') {
            New-Item -ItemType Directory -Path (Join-Path $fixtureRoot '.git') | Out-Null
        }
        $before = (Get-Location).Path
        $caught = $null
        try { Install-RepoDependencies -RepoRoot $fixtureRoot } catch { $caught = $_ }
        Assert-True ((Get-Location).Path -eq $before) 'Always restore the original directory.'
        if ($Scenario -eq 'repo-pnpm-failed') {
            Assert-True ($caught.Exception.Message -match 'pnpm.*42') 'Report the pnpm error code.'
        } elseif ($Scenario -eq 'repo-git-failed') {
            Assert-True ($caught.Exception.Message -match 'git.*43') 'Report the Git error code.'
        } elseif ($caught) {
            throw $caught
        }
        $expected = if ($Scenario -in @('repo-pnpm-failed', 'repo-no-git')) { 'pnpm' } else { 'pnpm,git' }
        Assert-True (($script:operations -join ',') -eq $expected) 'Do not configure Git after failure or in a parent repo.'
        return
    }
    Set-Content -LiteralPath (Join-Path $installerRoot 'setup.exe') -Value '' -Encoding ASCII
    ${env:ProgramFiles(x86)} = $fixtureRoot
    $env:COMPARETICA_TEST_MSVC_BIN = $binRoot
    if ($Scenario -ne 'new') {
        $productId = if ($Scenario -eq 'ide') { 'Microsoft.VisualStudio.Product.Community' } else { 'Microsoft.VisualStudio.Product.BuildTools' }
        $script:instance = [pscustomobject]@{ installationPath = $vsRoot; productId = $productId; displayName = 'Visual Studio'; channelId = 'VisualStudio.18.Release' }
    }
    if ($Scenario -in @('installed', 'missing-linker') -or $Scenario -like 'dev-shell*') { Add-CppFixture }
    if ($Scenario -eq 'dev-shell-legacy') {
        Set-Content -LiteralPath (Join-Path $shellRoot 'Launch-VsDevShell.ps1') -Encoding ASCII -Value 'param([switch]$SkipAutomaticLocation) throw "Use VsDevCmd for the legacy x64 environment."'
    }
    if ($Scenario -eq 'dev-shell-batch') {
        Remove-Item -LiteralPath (Join-Path $shellRoot 'Launch-VsDevShell.ps1')
        Assert-True (Test-VsCppInstalled) 'A complete installation with VsDevCmd must also be reused.'
    }
    if ($Scenario -eq 'missing-linker') { Remove-Item -LiteralPath (Join-Path $binRoot 'link.exe') }
    if ($Scenario -eq 'failed') { $script:exitCode = 1603 }
    if ($Scenario -eq 'incomplete') { $script:leaveIncomplete = $true }
    if ($Scenario -like 'reboot*') { $script:exitCode = 3010 }
    if ($Scenario -eq 'reboot-pending') { $script:leaveIncomplete = $true }

    if ($Scenario -like 'dev-shell*') {
        # Git for Windows can also expose link.exe. Only the first match should win.
        $otherBin = Join-Path $fixtureRoot 'Git\usr\bin'
        New-Item -ItemType Directory -Path $otherBin -Force | Out-Null
        Set-Content -LiteralPath (Join-Path $otherBin 'link.exe') -Value '' -Encoding ASCII
        $env:Path = "$otherBin;$env:Path"
        $env:COMPARETICA_TEST_FIRST_LINKER = $null
        if ($Scenario -eq 'dev-shell-shadowed') {
            $env:COMPARETICA_TEST_FIRST_LINKER = $otherBin
            $caught = $null
            try { Initialize-VsCppEnvironment } catch { $caught = $_ }
            Assert-True ($caught.Exception.Message -match 'link\.exe') 'Reject a different linker before MSVC on PATH.'
            return
        }
        $before = (Get-Location).Path
        Initialize-VsCppEnvironment
        Assert-True ((Get-Location).Path -eq $before) 'Initializing MSVC must preserve the working directory.'
        Assert-True ((Get-Command link.exe).Source -eq (Join-Path $binRoot 'link.exe')) 'MSVC linker must reach the current session PATH.'
        Assert-True ((Get-Command cl.exe).Source -eq (Join-Path $binRoot 'cl.exe')) 'MSVC compiler must reach the current session PATH.'
        if ($Scenario -ne 'dev-shell') {
            Assert-True ($env:LIB -eq $binRoot) 'The batch fallback must import library paths too.'
        }
    } else {
        $caught = $null
        try { Ensure-VsCppInstalled } catch { $caught = $_ }
        if ($Scenario -eq 'failed') {
            Assert-True ($caught.Exception.Message -match '1603') 'Setup must report the original error code.'
        } elseif ($Scenario -eq 'incomplete') {
            Assert-True ($caught.Exception.Message -match 'cl\.exe.*link\.exe') 'Setup must identify the missing tools.'
        } elseif ($Scenario -like 'reboot*') {
            if ($caught) { throw $caught }
            Assert-True $script:VsRestartRequired 'A pending restart must be propagated to the caller.'
        } else {
            if ($caught) { throw $caught }
            Assert-True (-not $script:VsRestartRequired) 'Do not request a restart after a successful install.'
            Assert-True (Test-VsCppInstalled) 'MSVC must actually exist after successful setup.'
            if ($Scenario -eq 'installed') {
                Assert-True ($script:operations.Count -eq 0) 'Complete installations must be reused.'
            } else {
                $expectedOperation = if ($Scenario -eq 'new') { 'install' } else { 'modify' }
                Assert-True ($script:operations.Count -eq 1 -and $script:operations[0] -eq $expectedOperation) 'Setup must choose the proper install or modify operation.'
            }
        }
    }
} finally {
    # Each fixture is created under the temporary directory and has a fixed prefix.
    $resolved = [IO.Path]::GetFullPath($fixtureRoot)
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if ($resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and (Split-Path $resolved -Leaf).StartsWith('comparetica-setup-test-')) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
