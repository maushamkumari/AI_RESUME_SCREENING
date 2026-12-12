param(
  [string]$FrontendUrl = 'http://127.0.0.1:5173',
  [string]$ApiUrl = 'http://127.0.0.1:4000',
  [string]$ParserUrl = 'http://127.0.0.1:8000',
  [string]$N8nUrl = 'none'
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$environment = @{}
foreach ($line in Get-Content -LiteralPath (Join-Path $projectRoot '.env')) {
  if (-not $line -or $line.TrimStart().StartsWith('#')) { continue }
  $separator = $line.IndexOf('=')
  if ($separator -lt 1) { continue }
  $key = $line.Substring(0, $separator).Trim()
  $value = $line.Substring($separator + 1).Trim().Trim('"').Trim("'")
  $environment[$key] = $value
}

function Assert-Check([bool]$condition, [string]$message) {
  if (-not $condition) { throw $message }
  Write-Host "PASS $message"
}

try {
  $front = Invoke-WebRequest -Uri $FrontendUrl -TimeoutSec 8 -UseBasicParsing
  Assert-Check ($front.StatusCode -eq 200) 'Frontend page responds'

  $api = Invoke-RestMethod -Uri "$ApiUrl/health" -TimeoutSec 8
  Assert-Check ($api.status -eq 'ok' -and $api.database -eq 'connected') 'API and MongoDB are healthy'

  if ($ParserUrl -and $ParserUrl -ne 'none') {
    $parser = Invoke-RestMethod -Uri "$ParserUrl/health" -TimeoutSec 8
    Assert-Check ($parser.status -eq 'ok') 'Python parser is healthy'
  } else {
    Write-Host 'SKIP Parser health URL is not exposed by the current deployment.'
  }

  if ($N8nUrl -and $N8nUrl -ne 'none') {
    $automation = Invoke-WebRequest -Uri "$N8nUrl/healthz" -TimeoutSec 8 -UseBasicParsing
    Assert-Check ($automation.StatusCode -eq 200) 'n8n automation service is healthy'
  } else {
    Write-Host 'SKIP n8n health URL was not requested.'
  }

  $loginBody = @{ email = $environment.ADMIN_EMAIL; password = $environment.ADMIN_PASSWORD } | ConvertTo-Json -Compress
  $login = Invoke-RestMethod -Uri "$ApiUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body $loginBody -TimeoutSec 10
  Assert-Check (-not [string]::IsNullOrWhiteSpace($login.token)) 'Admin login succeeds'
  $headers = @{ Authorization = "Bearer $($login.token)" }

  $jobs = Invoke-RestMethod -Uri "$ApiUrl/api/jobs" -Headers $headers -TimeoutSec 10
  $summary = Invoke-RestMethod -Uri "$ApiUrl/api/dashboard/summary" -Headers $headers -TimeoutSec 10
  Assert-Check ($null -ne $jobs.data -and $null -ne $summary.data) 'Authenticated HR API reads MongoDB data'

  $unauthorized = $false
  try {
    Invoke-RestMethod -Uri "$ApiUrl/api/automation/daily-shortlist" -TimeoutSec 8 | Out-Null
  } catch {
    $unauthorized = $_.Exception.Response.StatusCode.value__ -eq 401
  }
  Assert-Check $unauthorized 'Automation endpoint rejects missing secret'

  $digest = Invoke-RestMethod -Uri "$ApiUrl/api/automation/daily-shortlist" -Headers @{ 'X-Automation-Secret' = $environment.N8N_SHORTLIST_SECRET } -TimeoutSec 10
  $validDigest = $null -ne $digest.data -and $null -ne $digest.data.jobs
  if ($validDigest) {
    foreach ($job in $digest.data.jobs) {
      if ($job.candidates.Count -gt 10) { $validDigest = $false; break }
      foreach ($candidate in $job.candidates) {
        if ($null -eq $candidate.score -or $candidate.PSObject.Properties.Name -contains 'extractedText') { $validDigest = $false; break }
      }
      if (-not $validDigest) { break }
    }
  }
  Assert-Check $validDigest 'Authorized daily digest contains only scored top-ten results'
  Write-Host 'All local integration checks passed.'
} catch {
  Write-Error "Verification failed: $($_.Exception.Message)"
  exit 1
}
