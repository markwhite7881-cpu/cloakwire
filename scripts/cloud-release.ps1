# Assemble files from this workflow run only. Signing credentials are only
# exposed in the dedicated signing steps, never to the build or publisher.
[CmdletBinding()]
param(
    [ValidateSet('preflight','stage','verify','publish')][string]$Phase,
    [ValidateSet('all','windows','macos','android')][string]$Scope = 'all'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Import-Module (Join-Path $PSScriptRoot 'release-workflow.psm1') -Force
$repo = Split-Path -Parent $PSScriptRoot
$slug = 'markwhite7881-cpu/cloakwire'
if ($env:GITHUB_REPOSITORY -cne $slug -or $env:GITHUB_REF -cne 'refs/heads/main' -or
    $env:GITHUB_EVENT_NAME -cne 'workflow_dispatch') { throw 'Releases require a main branch dispatch.' }
$commit = Assert-ReleaseSource $repo
if ($commit -cne $env:GITHUB_SHA) { throw 'Source commit mismatch.' }
$versionInfo = node scripts/release-version.mjs check | ConvertFrom-Json
if ($LASTEXITCODE) { throw 'Version metadata is inconsistent.' }
$version = $versionInfo.version
$changelog = [IO.File]::ReadAllText((Join-Path $repo 'CHANGELOG.md'))
$notes = [regex]::Match($changelog, '(?ms)^## \[' + [regex]::Escape($version) + '\].*?(?=^## \[|\z)').Value
if (!$notes.Trim()) { throw "Missing changelog for $version" }
$publish = $env:RELEASE_MODE -ceq 'publish'
if (!$publish -and $env:RELEASE_MODE -cne 'rehearsal') { throw 'Unknown release mode.' }
if (($publish -or $env:EXPECTED_VERSION) -and $env:EXPECTED_VERSION -cne $version) {
    throw 'For publication, enter the exact version already prepared in main.'
}
function Read-ReleaseApi([string]$Path) {
    $data = gh api "repos/$slug/$Path"
    if ($LASTEXITCODE) { throw "Failed to verify $Path" }
    $data | ConvertFrom-Json
}
if ($Phase -in @('preflight','stage','publish')) {
    if ((Read-ReleaseApi 'git/ref/heads/main').object.sha -cne $commit) { throw 'main has moved. Start a fresh run.' }
    if ($publish) {
        $latest = Read-ReleaseApi 'releases/latest'
        $tags = @(gh api --paginate "repos/$slug/releases?per_page=100" --jq '.[] | select(.draft == false and .prerelease == false) | .tag_name')
        if ($LASTEXITCODE) { throw 'Could not verify release history.' }
        Assert-ReleaseVersionIncrease $version $latest.tag_name $tags
        $existing = @(Read-ReleaseApi "git/matching-refs/tags/v$version" | Where-Object ref -ceq "refs/tags/v$version")
        if ($existing.Count -gt 0 -and $existing[0].object.sha -cne $commit) { throw 'Tag belongs to another commit.' }
    }
}
if ($Phase -eq 'preflight') {
    "version=$version" >> $env:GITHUB_OUTPUT
    "started=$([DateTime]::UtcNow.ToString('o'))" >> $env:GITHUB_OUTPUT
    Write-Output "Validated $version from $commit ($Scope, $env:RELEASE_MODE)"
    return
}

$root = Join-Path $env:RUNNER_TEMP 'cw-release'
$dist = Join-Path $root 'packages'
$notesFile = Join-Path $root 'RELEASE_NOTES.md'
$utf8 = [Text.UTF8Encoding]::new($false)
$catalog = @(Get-ReleaseCatalog $repo -Scope $Scope)
$files = @($catalog | ForEach-Object {Join-Path $dist "Cloakwire_${version}_$($_.suffix)"})
$inputDir = Join-Path $env:RUNNER_TEMP 'incoming'
if ($Phase -eq 'stage') {
    New-Item -ItemType Directory -Path $dist -Force | Out-Null
    $groups = @{
        'windows-x86_64' = 'cloakwire-windows'
        'darwin-aarch64' = 'cloakwire-macos-aarch64'
        'darwin-x86_64' = 'cloakwire-macos-x64'
        'android-arm64-v8a' = 'cloakwire-android'
    }
    $platforms = @($catalog.platform | Sort-Object -Unique)
    $directories = @{}
    foreach ($platform in $platforms) {
        $directories[$platform] = Get-ReleaseInputDirectory $inputDir $groups[$platform] $platforms.Count
    }
    foreach ($item in $catalog) {
        $group = $directories[$item.platform]
        $name = "Cloakwire_${version}_$($item.suffix)"
        if ($item.platform -eq 'android-arm64-v8a') {
            $name = "Cloakwire_${version}_arm64-v8a_release-unsigned.apk"
            $target = Join-Path $root 'unsigned.apk'
        } else { $target = Join-Path $dist $name }
        $file = Get-Item -LiteralPath (Join-Path $group $name)
        if ($file.LinkType -or $file.Length -le 0) { throw "Invalid package $name" }
        Copy-Item -LiteralPath $file.FullName -Destination $target
    }
    $records = @(foreach ($platform in $platforms) {
        $group = $directories[$platform]
        $dependencies = Get-Content -Raw -LiteralPath (Join-Path $group 'inputs.json') | ConvertFrom-Json
        foreach ($dep in $dependencies) {
            if ($dep.name -cnotmatch '^[\w.\-]+$' -or $dep.sha256 -cnotmatch '^[0-9a-f]{64}$' -or $dep.size -le 0) { throw 'Invalid input record.' }
            [ordered]@{ name=$dep.name; size=$dep.size; sha256=$dep.sha256 }
        }
    })
    $expectedCounts = @{all=12;windows=3;macos=4;android=5}
    if ($records.Count -ne $expectedCounts[$Scope]) { throw 'Incomplete runtime input inventory.' }
    [IO.File]::WriteAllText((Join-Path $root 'inputs.json'),(ConvertTo-Json -InputObject $records),$utf8)
    git archive --format=tar.gz "--output=$root/source.tar.gz" $commit
    if ($LASTEXITCODE) { throw 'Source archive failed.' }
    return
}

[IO.File]::WriteAllText($notesFile,$notes,$utf8)
if ($Phase -eq 'verify') {
    $platforms = @($catalog | Where-Object updater | ForEach-Object platform)
    & "$PSScriptRoot/write-latest-json.ps1" -Version $version -DistPath $dist -OnlyPlatforms $platforms -NotesFile $notesFile -BaseUrl "https://github.com/$slug/releases/download/v$version"
    $hashLines = @($files | Sort-Object | ForEach-Object { (Get-FileHash -LiteralPath $_).Hash.ToLowerInvariant() + '  ' + [IO.Path]::GetFileName($_) })
    foreach ($name in @('SHA256SUMS.txt',"SHA256SUMS_v$version.txt")) {
        [IO.File]::WriteAllText((Join-Path $dist $name),($hashLines -join [char]10)+[char]10,$utf8)
    }
    $meta = [ordered]@{
        schema=1; version=$version; commit=$commit; scope=$Scope; run=$env:GITHUB_RUN_ID
        source_archive_sha256=(Get-FileHash "$root/source.tar.gz").Hash.ToLowerInvariant()
        started_at=$env:RELEASE_STARTED; completed_at=[datetime]::UtcNow.ToString('o')
        inputs=@(Get-Content -Raw "$root/inputs.json" | ConvertFrom-Json | ForEach-Object {$_})
        artifacts=@($files | ForEach-Object {Get-ReleaseFileRecord $_})
    }
    [IO.File]::WriteAllText((Join-Path $dist 'release-build.json'),($meta | ConvertTo-Json -Depth 8)+[char]10,$utf8)
}
$info = Get-Content -Raw "$dist/release-build.json" | ConvertFrom-Json
if ($info.commit -cne $commit -or $info.scope -cne $Scope -or $info.run -cne $env:GITHUB_RUN_ID -or $info.version -cne $version) {
    throw 'Release data belongs to another build.'
}
$expected = @(Get-ReleaseAssetNames $repo $version -IncludeBuildInfo -Scope $Scope)
if (Compare-Object $expected @(Get-ChildItem -Force $dist | ForEach-Object Name)) { throw 'Unexpected release contents.' }
$params = @{DistPath=$dist; Scope=$Scope; NotesFile=$notesFile; VerifierPath=$env:CW_VERIFIER}
& "$PSScriptRoot/publish-release.ps1" @params -ValidateOnly
if ($Phase -eq 'publish') {
    if (!$publish) { throw 'Rehearsal cannot publish.' }
    if (!$existing.Count) {
        gh api --method POST "repos/$slug/git/refs" -f "ref=refs/tags/v$version" -f "sha=$commit" --silent
        if ($LASTEXITCODE) { throw 'Could not create release tag.' }
    }
    & "$PSScriptRoot/publish-release.ps1" @params -Publish
} else {
    "### Verified CloakWire $version ($Scope, $env:RELEASE_MODE)" >> $env:GITHUB_STEP_SUMMARY
    "Commit $commit. Verified $($files.Count) signatures and $($expected.Count) release files." >> $env:GITHUB_STEP_SUMMARY
    if (!$publish) { 'Dry run only. No tag or release created. Signed files stay on the ephemeral runner.' >> $env:GITHUB_STEP_SUMMARY }
}
