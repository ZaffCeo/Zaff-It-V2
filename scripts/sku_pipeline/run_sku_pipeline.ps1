param(
    [string]$CsvPath = "",
    [string]$RawDir = "",
    [string]$WebpDir = "",
    [string]$JsonReport = "",
    [string]$CsvReport = "",
    [ValidateSet("supabase", "s3")]
    [string]$Provider = "supabase",
    [string]$Bucket = "sku-images",
    [string]$Prefix = "skus",
    [string]$BaseUrl = "",
    [switch]$AutoLookup
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

if (-not $CsvPath) { $CsvPath = Join-Path $ScriptDir "zaff_it_sku_feed.csv" }
if (-not $RawDir) { $RawDir = Join-Path $ScriptDir "raw_skus" }
if (-not $WebpDir) { $WebpDir = Join-Path $ScriptDir "ready_webp" }
if (-not $JsonReport) { $JsonReport = Join-Path $ScriptDir "reports\sku_report.json" }
if (-not $CsvReport) { $CsvReport = Join-Path $ScriptDir "reports\sku_report.csv" }
$AttributionReport = Join-Path $ScriptDir "reports\source_attribution.json"
$UploadReport = Join-Path $ScriptDir "reports\upload_report.json"
$CatalogueSql = Join-Path $ScriptDir "reports\catalogue_image_update.sql"

$VenvActivate = Join-Path $ScriptDir "venv\Scripts\Activate.ps1"
if (-not (Test-Path $VenvActivate)) {
    Write-Error "Virtual environment not found at $VenvActivate. Run 'python -m venv $ScriptDir\venv' first."
    exit 1
}

Write-Host "[1/3] Activating virtual environment..." -ForegroundColor Cyan
& $VenvActivate

Write-Host "[2/3] Running SKU matching, download, and WebP QA pipeline..." -ForegroundColor Cyan
$OrchArgs = @(
    (Join-Path $ScriptDir "orchestrate_sku_images.py"),
    "--csv", $CsvPath,
    "--raw-dir", $RawDir,
    "--webp-dir", $WebpDir,
    "--json-out", $JsonReport,
    "--csv-out", $CsvReport,
    "--attribution-out", $AttributionReport
)
if ($AutoLookup) {
    $OrchArgs += "--auto-lookup"
}

python @OrchArgs

if ($LASTEXITCODE -ne 0) {
    Write-Warning "orchestrate_sku_images.py finished with some SKU warnings/failures (exit code $LASTEXITCODE)."
}

if (-not (Test-Path $JsonReport)) {
    Write-Error "Report file not generated at $JsonReport. Stopping before upload dry-run."
    exit 1
}

Write-Host "[3/3] Running upload_ready_skus.py in DRY-RUN mode..." -ForegroundColor Cyan
python (Join-Path $ScriptDir "upload_ready_skus.py") `
    --report $JsonReport `
    --provider $Provider `
    --bucket $Bucket `
    --prefix $Prefix `
    --out-json $UploadReport `
    --sql-out $CatalogueSql `
    --base-url $BaseUrl `
    --dry-run

if ($LASTEXITCODE -ne 0) {
    Write-Error "Upload dry-run reported errors (exit code $LASTEXITCODE)."
    exit $LASTEXITCODE
}

Write-Host "`nDone! Check $CsvReport, $AttributionReport, $UploadReport, and $CatalogueSql before running a live upload." -ForegroundColor Green
