param()

$i18nPath = "src/lib/i18n.tsx"
$lines = Get-Content -LiteralPath $i18nPath -Encoding UTF8

function Get-DictKeys($lines, $startMarker, $endMarker) {
    $inBlock = $false
    $keys = New-Object System.Collections.Generic.HashSet[string]
    foreach ($line in $lines) {
        if ($line -match [regex]::Escape($startMarker)) { $inBlock = $true; continue }
        if ($inBlock -and $line -match [regex]::Escape($endMarker)) { break }
        if ($inBlock -and $line -match '^\s*"([^"]+)"\s*:') {
            [void]$keys.Add($Matches[1])
        }
    }
    return $keys
}

$enKeys = Get-DictKeys $lines 'export const en: Dict = {' 'export const zh: Dict = {'
$zhKeys = Get-DictKeys $lines 'export const zh: Dict = {' 'export const zhHant'

# contact-i18n.ts ships its own en/zh blocks that get merged into DICTS at
# runtime (mergeContactIntoDicts) -- include them so audits don't flag
# contact.* keys as missing just because they live in a separate file.
$contactPath = "src/lib/contact-i18n.ts"
if (Test-Path $contactPath) {
    $contactLines = Get-Content -LiteralPath $contactPath -Encoding UTF8
    $contactEnKeys = @(Get-DictKeys $contactLines 'const en: ContactDict = {' 'const zh: ContactDict = {')
    $contactZhKeys = @(Get-DictKeys $contactLines 'const zh: ContactDict = {' 'const th = pack({')
    $enKeys = [System.Collections.Generic.HashSet[string]]::new([string[]](@($enKeys) + $contactEnKeys))
    $zhKeys = [System.Collections.Generic.HashSet[string]]::new([string[]](@($zhKeys) + $contactZhKeys))
}

Write-Output "EN keys: $($enKeys.Count)"
Write-Output "ZH keys: $($zhKeys.Count)"

# Save key lists
$enKeys | Sort-Object | Set-Content -Encoding UTF8 "scripts/_en_keys.txt"
$zhKeys | Sort-Object | Set-Content -Encoding UTF8 "scripts/_zh_keys.txt"

# Now scan routes+components for t()/tx() calls
$files = Get-ChildItem -Path "src/routes","src/components" -Recurse -Include *.tsx,*.ts

$usedKeys = [System.Collections.Generic.Dictionary[string,string]]::new()
$pattern = '\btx?\(\s*"([a-zA-Z0-9_.\-]+)"\s*(?:,\s*"((?:[^"\\]|\\.)*)")?\s*\)'

foreach ($f in $files) {
    $content = Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8
    $ms = [regex]::Matches($content, $pattern)
    foreach ($m in $ms) {
        $k = $m.Groups[1].Value
        $fb = $m.Groups[2].Value
        if (-not $usedKeys.ContainsKey($k)) {
            $usedKeys[$k] = $fb
        }
    }
}

Write-Output "Used keys total: $($usedKeys.Count)"

$missingFromEn = @()
foreach ($k in $usedKeys.Keys) {
    if (-not $enKeys.Contains($k)) {
        $missingFromEn += "$k`t$($usedKeys[$k])"
    }
}
Write-Output "Missing from EN: $($missingFromEn.Count)"
$missingFromEn | Sort-Object | Set-Content -Encoding UTF8 "scripts/_missing_from_en.txt"

$missingFromZh = @()
foreach ($k in $usedKeys.Keys) {
    if (-not $zhKeys.Contains($k)) {
        $missingFromZh += "$k`t$($usedKeys[$k])"
    }
}
Write-Output "Missing from ZH: $($missingFromZh.Count)"
$missingFromZh | Sort-Object | Set-Content -Encoding UTF8 "scripts/_missing_from_zh.txt"

# --- CJK check on the `en` value side (i18n.tsx + contact-i18n.ts) ---
function Get-CjkValueLines($lines, $startMarker, $endMarker) {
    $inBlock = $false
    $hits = @()
    foreach ($line in $lines) {
        if ($line -match [regex]::Escape($startMarker)) { $inBlock = $true; continue }
        if ($inBlock -and $line -match [regex]::Escape($endMarker)) { break }
        # Match `"key": "value"` and check only the VALUE (group 2) for CJK,
        # since some keys intentionally embed Chinese enum identifiers
        # (e.g. contact.status.未添加) while their displayed value is English.
        if ($inBlock -and $line -match '^\s*"([^"]+)"\s*:\s*"((?:[^"\\]|\\.)*)"') {
            $val = $Matches[2]
            if ($val -match '[\u4e00-\u9fff]') {
                $hits += "$($Matches[1])`t$val"
            }
        }
    }
    return $hits
}

$enCjk = Get-CjkValueLines $lines 'export const en: Dict = {' 'export const zh: Dict = {'
$enCjk += Get-CjkValueLines $contactLines 'const en: ContactDict = {' 'const zh: ContactDict = {'
Write-Output "EN dict lines containing CJK: $($enCjk.Count)"
$enCjk | Set-Content -Encoding UTF8 "scripts/_en_cjk_hits.txt"
