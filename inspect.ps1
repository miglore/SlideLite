$ErrorActionPreference='Stop'
$exe=[System.Reflection.Assembly]::Load([IO.File]::ReadAllBytes("$pwd/SlideLite.exe"))
$exe.GetReferencedAssemblies()|% {$_.FullName}
foreach ($part in $exe.GetManifestResourceNames()){
 $stream=$exe.GetManifestResourceStream($part)
 $ms=New-Object IO.MemoryStream
 $stream.CopyTo($ms)
 $file=if ($part -eq 'page'){'page.html'}else{"$part.zip"}
 if([Convert]::ToBase64String($ms.ToArray()) -ne [Convert]::ToBase64String([IO.File]::ReadAllBytes("$pwd/$file"))){throw 'resource mismatch'}
 Write-Host "$part matches." $stream.Length
}
