param(
    [string]$ContainerName = "fintrack-postgres",
    [string]$DbUser = "fintrack",
    [string]$DbName = "fintrack",
    [string]$BackupDir = ".\backups"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$outFile = Join-Path $BackupDir "${DbName}_${timestamp}.sql"

Write-Host "Backing up PostgreSQL database '$DbName' from container '$ContainerName'..."
docker exec $ContainerName pg_dump -U $DbUser -d $DbName --no-owner --no-privileges | Out-File -FilePath $outFile -Encoding utf8
Write-Host "Backup saved to $outFile"
