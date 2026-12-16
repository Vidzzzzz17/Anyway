[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('fixture','store')][string]$Mode,
    [Parameter(Mandatory)][string]$PackageName,
    [Parameter(Mandatory)][string]$Publisher,
    [Parameter(Mandatory)][string]$PublisherDisplayName,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\.0$')][string]$Version,
    [switch]$VerifyEditor
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$desktop = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$appDirectory = (Resolve-Path (Join-Path $desktop 'release/win-unpacked')).Path
$kitDirectory = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Windows Kits/10/bin'
$makeAppx = Get-ChildItem -LiteralPath $kitDirectory -Directory |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+\.\d+$' } |
    Sort-Object { [version]$_.Name } -Descending |
    ForEach-Object { Join-Path $_.FullName 'x64/makeappx.exe' } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
    Select-Object -First 1
if (-not $makeAppx) { throw 'Install a Windows SDK that includes x64 MakeAppx.' }
if (-not (Test-Path -LiteralPath (Join-Path $appDirectory 'Anyway.exe') -PathType Leaf)) {
    throw 'Build the x64 unpacked editor before packaging.'
}

$profile = Join-Path ([IO.Path]::GetTempPath()) ('anyway-msix-' + [Guid]::NewGuid().ToString('N'))
$stage = New-Item -Path (Join-Path $profile 'stage') -ItemType Directory -Force
$extract = Join-Path $profile 'extracted'
$output = Join-Path $desktop 'release'
$name = if ($Mode -eq 'fixture') { "Anyway-Store-FIXTURE-$Version-x64.msix" } else { "Anyway-Store-$Version-x64.msix" }
$package = Join-Path $profile $name
$finalPackage = Join-Path $output $name
$shaFile = "$finalPackage.sha256"
if ((Test-Path -LiteralPath $finalPackage) -or (Test-Path -LiteralPath $shaFile)) {
    Remove-Item -LiteralPath $profile -Recurse -Force
    throw 'This output version already exists; use a clean release directory or a newer version.'
}

try {
    & node (Join-Path $PSScriptRoot 'msix-manifest.mjs') (Join-Path $stage.FullName 'AppxManifest.xml') $Mode $Version $PackageName $Publisher $PublisherDisplayName
    if ($LASTEXITCODE) { throw 'MSIX manifest generation failed.' }
    Get-ChildItem -LiteralPath $appDirectory -Force | Copy-Item -Destination $stage.FullName -Recurse -Force

    Add-Type -AssemblyName System.Drawing
    $assetFolder = New-Item -Path (Join-Path $stage.FullName 'Assets') -ItemType Directory
    $logo = [Drawing.Image]::FromFile((Join-Path $desktop 'build/icon.png'))
    try {
        foreach ($entry in @{ 'StoreLogo.png' = 50; 'Square44x44Logo.png' = 44; 'Square150x150Logo.png' = 150 }.GetEnumerator()) {
            $size = [int]$entry.Value
            $bmp = [Drawing.Bitmap]::new($size, $size)
            try {
                $g = [Drawing.Graphics]::FromImage($bmp)
                try {
                    $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                    $g.DrawImage($logo, 0, 0, $size, $size)
                } finally { $g.Dispose() }
                $bmp.Save((Join-Path $assetFolder.FullName $entry.Key), [Drawing.Imaging.ImageFormat]::Png)
            } finally { $bmp.Dispose() }
        }
    } finally { $logo.Dispose() }

    & $makeAppx pack /h SHA256 /d $stage.FullName /p $package
    if ($LASTEXITCODE) { throw 'Windows SDK rejected MSIX packaging.' }
    & $makeAppx unpack /p $package /d $extract
    if ($LASTEXITCODE) { throw 'Could not unpack the generated MSIX.' }

    [xml]$manifest = Get-Content -LiteralPath (Join-Path $extract 'AppxManifest.xml') -Raw
    $identity = $manifest.Package.Identity
    if ($identity.GetAttribute("Name") -cne $PackageName -or $identity.GetAttribute("Publisher") -cne $Publisher -or
        $identity.GetAttribute('Version') -cne $Version -or $identity.GetAttribute('ProcessorArchitecture') -cne 'x64' -or
        $manifest.Package.Properties.PublisherDisplayName -cne $PublisherDisplayName) {
        throw 'The packaged manifest does not match the supplied identity.'
    }
    $archive = [IO.Compression.ZipFile]::OpenRead($package)
    try {
        if (-not $archive.GetEntry('AppxBlockMap.xml')) { throw 'The package is missing its block map.' }
    } finally { $archive.Dispose() }
    $unpackedExe = Join-Path $extract 'Anyway.exe'
    $before = Get-FileHash -LiteralPath (Join-Path $appDirectory 'Anyway.exe') -Algorithm SHA256
    $after = Get-FileHash -LiteralPath $unpackedExe -Algorithm SHA256
    if ($before.Hash -cne $after.Hash) { throw 'The MSIX changed the packaged editor binary.' }

    if ($VerifyEditor) {
        $root = (Resolve-Path (Join-Path $desktop '..')).Path
        Push-Location $root
        $old = $env:ANYWAY_CHECK_WORKSPACE_PRIVACY
        try {
            $env:ANYWAY_CHECK_WORKSPACE_PRIVACY = '1'
            & node .github/anyway-reviewed-desktop.mjs $unpackedExe
            if ($LASTEXITCODE) { throw 'The MSIX payload did not pass its editor smoke checks.' }
        } finally {
            $env:ANYWAY_CHECK_WORKSPACE_PRIVACY = $old
            Pop-Location
        }
    }

    $sha = (Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash.ToLowerInvariant()
    Move-Item -LiteralPath $package -Destination $finalPackage
    "$sha  $name" | Set-Content -LiteralPath $shaFile -Encoding ascii
    Write-Output "MSIX pack/unpack, identity and editor digest verified: $name"
} finally {
    Remove-Item -LiteralPath $profile -Recurse -Force
}
