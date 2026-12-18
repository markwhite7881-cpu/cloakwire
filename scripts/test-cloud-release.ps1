# Child process of test-publish-release.ps1. The fixture contains tiny signed
# files, an ephemeral test public key, and a GitHub CLI stub with local state.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Project,
    [Parameter(Mandatory)][string]$Stage,
    [Parameter(Mandatory)][string]$Verifier,
    [Parameter(Mandatory)][string]$MockCli
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$fixture = Split-Path $Project -Parent
$statePath = $env:CLOAKWIRE_GH_STATE
$initial = Get-Content -Raw -LiteralPath $statePath
$mock = Join-Path $fixture 'gh.cmd'
Copy-Item -LiteralPath $MockCli -Destination $mock
$env:PATH = "$fixture;$env:PATH"
$env:GH_TOKEN = 'fixture-only'
$env:GITHUB_TOKEN = 'fixture-only'
if ((Get-Command gh).Source -ne $mock -or (Get-Command gh -CommandType Application | Select-Object -First 1).Source -ne $mock) {
    throw 'Only the fixture GitHub stub may be used for release tests.'
}
Set-Location $Project
$env:GITHUB_REPOSITORY = 'markwhite7881-cpu/cloakwire'
$env:GITHUB_REF = 'refs/heads/main'
$env:GITHUB_EVENT_NAME = 'workflow_dispatch'
$env:GITHUB_SHA = (git rev-parse HEAD)
$env:GITHUB_RUN_ID = '12345'
$env:GITHUB_OUTPUT = Join-Path $fixture 'output'
$env:GITHUB_STEP_SUMMARY = Join-Path $fixture 'summary'
$env:RELEASE_STARTED = [datetime]::UtcNow.ToString('o')
$env:CW_VERIFIER = $Verifier
$env:RELEASE_MODE = 'publish'
$env:EXPECTED_VERSION = '1.4.8'
function Assert-Blocked([scriptblock]$Action, [string]$Message) {
    try { & $Action } catch {
        if ($_.Exception.Message -match $Message) { return }
        throw
    }
    throw "Expected a rejection matching $Message"
}
Assert-Blocked { ./scripts/cloud-release.ps1 -Phase preflight } 'exact version'
$env:EXPECTED_VERSION = '1.4.9'
$env:GITHUB_REF = 'refs/heads/test'
Assert-Blocked { ./scripts/cloud-release.ps1 -Phase preflight } 'main branch'
$env:GITHUB_REF = 'refs/heads/main'
$counts = @{windows=8; macos=12; android=6; all=18}
$groups = @{
    'windows-x86_64' = @('windows',3)
    'darwin-aarch64' = @('macos-aarch64',2)
    'darwin-x86_64' = @('macos-x64',2)
    'android-arm64-v8a' = @('android',5)
}
foreach ($scope in $counts.Keys) {
    $state = $initial | ConvertFrom-Json
    $state.failUpload = $false
    $state | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $statePath -Encoding utf8NoBOM
    $env:RELEASE_MODE = 'rehearsal'
    $env:RUNNER_TEMP = Join-Path $fixture $scope
    ./scripts/cloud-release.ps1 -Phase preflight -Scope $scope
    $catalog = @(Get-ReleaseCatalog $Project -Scope $scope)
    foreach ($artifact in $catalog) {
        $group,$count = $groups[$artifact.platform]
        $dir = Join-Path $env:RUNNER_TEMP "incoming/cloakwire-$group"
        $null = New-Item -ItemType Directory -Force -Path $dir
        $records = @(1..$count | ForEach-Object { @{name="$group-$_";size=1;sha256='1'*64} })
        ConvertTo-Json -InputObject $records | Set-Content "$dir/inputs.json"
        $name = "Cloakwire_1.4.9_$($artifact.suffix)"
        Copy-Item "$Stage/$name" (Join-Path $dir $name.Replace('.apk','_release-unsigned.apk'))
    }
    ./scripts/cloud-release.ps1 -Phase stage -Scope $scope
    $dist = Join-Path $env:RUNNER_TEMP 'cw-release/packages'
    foreach ($artifact in $catalog) {
        $name = "Cloakwire_1.4.9_$($artifact.suffix)"
        if ($name.EndsWith('.apk')) { Copy-Item "$env:RUNNER_TEMP/cw-release/unsigned.apk" "$dist/$name" }
        Copy-Item "$Stage/$name.sig" $dist
    }
    ./scripts/cloud-release.ps1 -Phase verify -Scope $scope
    Assert-Blocked { ./scripts/cloud-release.ps1 -Phase publish -Scope $scope } 'Rehearsal cannot publish'
    $state = Get-Content -Raw $statePath | ConvertFrom-Json
    if ($state.calls | Where-Object { $_ -contains '--method' -or $_ -contains 'upload' }) { throw 'Rehearsal attempted a write.' }

    $env:RELEASE_MODE = 'publish'
    ./scripts/cloud-release.ps1 -Phase preflight -Scope $scope
    $env:GITHUB_RUN_ID = '99999'
    Assert-Blocked { ./scripts/cloud-release.ps1 -Phase publish -Scope $scope } 'another build'
    $env:GITHUB_RUN_ID = '12345'
    if ($scope -eq 'windows') {
        $msi = 'Cloakwire_1.4.9_x64_en-US.msi'
        Add-Content "$dist/$msi" 'tamper'
        Assert-Blocked { ./scripts/cloud-release.ps1 -Phase publish -Scope $scope } 'verifier failed'
        Copy-Item "$Stage/$msi" $dist -Force
    }
    ./scripts/cloud-release.ps1 -Phase publish -Scope $scope
    $state = Get-Content -Raw $statePath | ConvertFrom-Json
    if ($state.tagged -ne $env:GITHUB_SHA -or $state.promotions -ne 1 -or $state.release.assets.Count -ne $counts[$scope]) {
        throw "Invalid simulated publication for $scope"
    }
}
Write-Output 'PASS: cloud release rehearsals, safeguards and mock publication across all four scopes.'
