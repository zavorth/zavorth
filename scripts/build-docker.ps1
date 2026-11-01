<# 
.SYNOPSIS
    Creates minimal build context and builds Docker image for Zavorth Agent.

.DESCRIPTION
    This script creates a temporary directory with only the files needed for
    the Docker build, then builds the image. This avoids sending the entire
    repository (including node_modules, .next cache, etc.) to the Docker daemon.

.USAGE
    .\scripts\build-docker.ps1 [-ImageName "zavorth/agent:latest"]
#>

param(
    [string]$ImageName = "zavorth/agent:latest"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$repoRoot = Resolve-Path "$scriptDir\.."
$buildDir = Join-Path $repoRoot ".docker-build-context"

$excludeDirs = @(
    'node_modules', '.next', '.turbo', '.git', 'dist', 'build', 'data', 'logs',
    '.zavorth', 'apps', 'assets', 'agent', 'bin', 'config', 'deploy', 'devtools',
    'examples', 'infra', 'install', 'ops', 'packages', 'packaging', 'plugin-catalog',
    'plugins', 'qa', 'runtime', 'scratch', 'sdk', 'skill-library', 'skills',
    'tools', 'zavorth-bridge-extension', '.slim', '.worktrees', '.githooks',
    '.github', '.agents', '.tmp', 'tmp', 'tmp-*', '__mocks__', 'tests',
    'docs', 'documentation', 'scripts', '.vscode', '.idea'
)

$excludeFiles = @(
    '*.log', '*.lock', '*.bak', '*.tmp', '*.tsbuildinfo',
    'package-lock.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
    '*.md', '*.json', '*.yaml', '*.yml', '*.toml',
    '!package.json', '!tsconfig.json', '!Dockerfile'
)

function Write-LogInfo { param([string]$Message) Write-Host " [build] $Message" }
function Write-LogOk { param([string]$Message) Write-Host "   `u2713 $Message" -ForegroundColor Green }
function Write-LogError { param([string]$Message) Write-Host "   `u2717 $Message" -ForegroundColor Red }

function Copy-DirectoryFiltered {
    param(
        [string]$Source,
        [string]$Destination,
        [string[]]$ExcludeDirs,
        [string[]]$ExcludeFiles
    )
    
    $sourceItems = Get-ChildItem -Path $Source -Force -ErrorAction SilentlyContinue
    foreach ($item in $sourceItems) {
        $name = $item.Name
        $destPath = Join-Path $Destination $name
        
        if ($item.PSIsContainer) {
            if ($ExcludeDirs -contains $name) { continue }
            if ($null -ne (New-Item -ItemType Directory -Path $destPath -Force -ErrorAction SilentlyContinue)) {
                Copy-DirectoryFiltered -Source $item.FullName -Destination $destPath -ExcludeDirs $ExcludeDirs -ExcludeFiles $ExcludeFiles
            }
        } else {
            $excluded = $false
            foreach ($pattern in $ExcludeFiles) {
                if ($pattern -like '!*') {
                    $positive = $pattern.Substring(1)
                    if ($name -like $positive) { $excluded = $false; break }
                } elseif ($name -like $pattern) {
                    $excluded = $true; break
                }
            }
            if (-not $excluded) {
                Copy-Item $item.FullName $destPath -Force
            }
        }
    }
}

function Write-LogInfo { param([string]$Message) Write-Host " [build] $Message" }
function Write-LogOk { param([string]$Message) Write-Host "   `u2713 $Message" -ForegroundColor Green }
function Write-LogError { param([string]$Message) Write-Host "   `u2717 $Message" -ForegroundColor Red }

try {
    Write-Host " [build] Creating minimal build context at $buildDir..."
    if (Test-Path $buildDir) { Remove-Item -Recurse -Force $buildDir }
    New-Item -ItemType Directory -Path $buildDir | Out-Null

    Write-Host " [build] Copying package files..."
    Copy-Item "$repoRoot\package.json" "$buildDir\"
    if (Test-Path "$repoRoot\package-lock.json") {
        Copy-Item "$repoRoot\package-lock.json" "$buildDir\"
    }

    Write-Host " [build] Copying src/ (filtered)..."
    New-Item -ItemType Directory -Path "$buildDir\src" -Force | Out-Null
    Copy-DirectoryFiltered -Source "$repoRoot\src" -Destination "$buildDir\src" -ExcludeDirs $excludeDirs -ExcludeFiles $excludeFiles

    Write-Host " [build] Copying tsconfig.json..."
    Copy-Item "$repoRoot\tsconfig.json" "$buildDir\"

    Write-Host " [build] Copying Dockerfile..."
    Copy-Item "$repoRoot\Dockerfile" "$buildDir\"

    $contextSize = (Get-ChildItem -Recurse $buildDir | Measure-Object -Property Length -Sum).Sum
    $sizeMB = [math]::Round($contextSize / 1MB, 2)
    Write-Host "   `u2713 Build context created: ${sizeMB} MB"

    Write-Host " [build] Building Docker image: $ImageName"
    docker build -t $ImageName $buildDir

    Write-Host "   `u2713 Docker image built successfully: $ImageName"
}
finally {
    Write-Host " [build] Cleaning up build context..."
    if (Test-Path $buildDir) { Remove-Item -Recurse -Force $buildDir -ErrorAction SilentlyContinue }
}