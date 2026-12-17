# Makes a game's Android upload key and puts it in the game's GitHub secrets.
#
#   powershell -ExecutionPolicy Bypass -File scripts\new-android-upload-key.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\new-android-upload-key.ps1 -Name mindfulness -Repo EVCV-Studios/mindfulness-app
#
# Leaves <name>-upload.jks and <name>-upload-passwords.txt in a folder in your
# user folder (not OneDrive). Save both in the password manager, then delete
# the folder. Nothing secret is printed on screen.
param(
  [string]$Name = 'doscape',
  [string]$Repo = 'EVCV-Studios/DOSCAPE'
)
$ErrorActionPreference = 'Stop'

$keytool = (Get-Command keytool -ErrorAction SilentlyContinue).Source
if (-not $keytool) {
  $keytool = Get-ChildItem 'C:\Program Files\Eclipse Adoptium\*\bin\keytool.exe', 'C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $keytool) { throw 'keytool not found: install a Java JDK (e.g. Eclipse Adoptium).' }
gh auth status *> $null
if ($LASTEXITCODE -ne 0) { throw 'gh is not signed in: run "gh auth login" first.' }

$dir = Join-Path $HOME "$Name-upload-key"
$jks = Join-Path $dir "$Name-upload.jks"
$txt = Join-Path $dir "$Name-upload-passwords.txt"
if (Test-Path $jks) { throw "$jks already exists: not overwriting an upload key." }
New-Item -ItemType Directory -Force $dir | Out-Null

# A random 32-character password. PKCS12 keystores use one password for the
# store and the key, so ANDROID_KEYSTORE_PASSWORD and ANDROID_KEY_PASSWORD match.
$chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
$bytes = [byte[]]::new(32)
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$password = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
$alias = 'upload'

& $keytool -genkeypair -keystore $jks -storetype PKCS12 -alias $alias `
  -keyalg RSA -keysize 4096 -validity 10000 `
  -storepass $password -keypass $password `
  -dname 'CN=EVCV Limited, O=EVCV Limited, C=GB' *> $null
if ($LASTEXITCODE -ne 0) { throw 'keytool failed to make the key.' }

$secrets = [ordered]@{
  ANDROID_KEYSTORE_BASE64   = [Convert]::ToBase64String([IO.File]::ReadAllBytes($jks))
  ANDROID_KEYSTORE_PASSWORD = $password
  ANDROID_KEY_ALIAS         = $alias
  ANDROID_KEY_PASSWORD      = $password
}
foreach ($k in $secrets.Keys) {
  # Through stdin, so the value never appears in a command line.
  $secrets[$k] | gh secret set "RELEASE_$k" -R $Repo --env android-release
  if ($LASTEXITCODE -ne 0) { throw "Couldn't set $k on $Repo." }
}

@"
$Name Android upload key (Google Play), made $(Get-Date -Format 'yyyy-MM-dd')
Keystore file: $Name-upload.jks (keep it with this note)
Alias: $alias
Keystore password: $password
Key password: the same
GitHub: the 4 RELEASE_ANDROID_* secrets on $Repo
"@ | Set-Content -Encoding utf8 $txt

Remove-Variable password, secrets, bytes
Write-Host "Done. The 4 RELEASE_ANDROID_* secrets are on $Repo."
Write-Host "Now save both files in $dir to your password manager, then delete that folder."
