param(
  [string]$BaseUrl = "https://ai.shuogpt.com",
  [string]$ApiOrigin = "https://api.shuogpt.com",
  [string]$Repo = "lauriescher68-hub/SHUOGPT-Desktop",
  [string]$Environment = "production"
)

$ErrorActionPreference = "Continue"

function Write-Section {
  param([string]$Title)
  Write-Host ""
  Write-Host "== $Title ==" -ForegroundColor Cyan
}

function Test-CommandExists {
  param([string]$Name)
  $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

Write-Section "SHUOGPT P0 verification"
Write-Host "BaseUrl:   $BaseUrl"
Write-Host "ApiOrigin: $ApiOrigin"
Write-Host "Repo:      $Repo"
Write-Host "Env:       $Environment"

Write-Section "1. Route smoke test"
if (Test-CommandExists "bun") {
  bun run verify:routes $BaseUrl
  $routeExit = $LASTEXITCODE
} else {
  Write-Warning "bun is not installed or not in PATH."
  $routeExit = 127
}

Write-Section "2. VPS CORS preflight"
$corsExit = 0
try {
  $cors = curl.exe -i --max-time 20 -X OPTIONS "$ApiOrigin/users/me" `
    -H "Origin: $BaseUrl" `
    -H "Access-Control-Request-Method: GET" `
    -H "Access-Control-Request-Headers: authorization,content-type"
  $corsText = ($cors | Out-String)
  $corsText
  if ($corsText -notmatch "HTTP/\S+\s+200" -or $corsText -notmatch "Access-Control-Allow-Origin:\s*$([regex]::Escape($BaseUrl))") {
    $corsExit = 1
    Write-Warning "CORS preflight did not prove $BaseUrl is allowed."
  }
} catch {
  $corsExit = 1
  Write-Warning "CORS preflight failed: $($_.Exception.Message)"
}

Write-Section "3. GitHub production environment"
$requiredSecrets = @("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "SHUOGPT_CHAT_API_KEY")
$requiredVariables = @(
  "SHUOGPT_CHAT_MODEL",
  "SHUOGPT_CHAT_URL",
  "VITE_PUBLIC_ADMIN_HOST",
  "VITE_PUBLIC_API_HOST",
  "VITE_PUBLIC_STUDIO_HOST",
  "VITE_PUBLIC_WORKBENCH_HOST",
  "VITE_PUBLIC_WWW_HOST"
)

$githubExit = 0
if (Test-CommandExists "gh") {
  $secretNames = @(gh secret list --repo $Repo --env $Environment 2>$null | ForEach-Object { ($_ -split "\s+")[0] } | Where-Object { $_ })
  $variableNames = @(gh variable list --repo $Repo --env $Environment 2>$null | ForEach-Object { ($_ -split "\s+")[0] } | Where-Object { $_ })

  Write-Host "Secrets present:" ($secretNames -join ", ")
  Write-Host "Variables present:" ($variableNames -join ", ")

  foreach ($name in $requiredSecrets) {
    if ($secretNames -notcontains $name) {
      $githubExit = 1
      Write-Warning "Missing GitHub environment secret: $name"
    }
  }

  foreach ($name in $requiredVariables) {
    if ($variableNames -notcontains $name) {
      $githubExit = 1
      Write-Warning "Missing GitHub environment variable: $name"
    }
  }

  Write-Section "4. Recent GitHub runs"
  gh run list --repo $Repo --limit 8
} else {
  $githubExit = 127
  Write-Warning "GitHub CLI is not installed or not in PATH."
}

Write-Section "Summary"
Write-Host "Routes: $routeExit"
Write-Host "CORS:   $corsExit"
Write-Host "GitHub: $githubExit"

if ($routeExit -ne 0 -or $corsExit -ne 0 -or $githubExit -ne 0) {
  Write-Host "P0 verification is not complete yet." -ForegroundColor Yellow
  exit 1
}

Write-Host "P0 verification passed." -ForegroundColor Green
