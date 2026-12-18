# Verify release evidence; this script never signs, installs, or publishes.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string]$Installer,
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string]$InstalledEditor,
    [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ExpectedSha256,
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string]$ExpectedPublisher
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$installerPath = (Get-Item -LiteralPath $Installer).FullName
$editorPath = (Get-Item -LiteralPath $InstalledEditor).FullName
if ([StringComparer]::OrdinalIgnoreCase.Equals($installerPath, $editorPath)) {
    throw 'Provide the installer and the editor executable from a clean installation.'
}
if ([IO.Path]::GetFileName($editorPath) -cne 'Anyway.exe' -or
    [IO.Path]::GetFileName($installerPath) -notmatch '^Anyway-Setup-[0-9]+\.[0-9]+\.[0-9]+-x64\.exe$') {
    throw 'Expected an Anyway x64 installer and Anyway.exe.'
}
$actual = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash
if (-not [StringComparer]::OrdinalIgnoreCase.Equals($actual, $ExpectedSha256)) {
    throw 'The installer digest does not match the tested build.'
}
foreach ($binary in @($installerPath, $editorPath)) {
    $signature = Get-AuthenticodeSignature -LiteralPath $binary
    if ($signature.Status -ne 'Valid' -or -not $signature.SignerCertificate) {
        throw "Public release blocked: $([IO.Path]::GetFileName($binary)) has no valid publisher signature ($($signature.Status))."
    }
    if ($signature.SignerCertificate.Subject -cne $ExpectedPublisher) {
        throw "Public release blocked: $([IO.Path]::GetFileName($binary)) was not signed by the expected publisher."
    }
    if (-not $signature.TimeStamperCertificate) {
        throw "Public release blocked: $([IO.Path]::GetFileName($binary)) has no trusted timestamp."
    }
}
Write-Output "Verified the tested installer digest and timestamped publisher signatures."
