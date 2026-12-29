# Run from a non-public working directory together with compile-hamm.py
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$base='https://www.wfs.nrw.de/geobasis/wfs_nw_inspire-adressen_gebref?SERVICE=WFS&REQUEST=GetFeature&Version=2.0.0&Typenames=ad:'
function Save-HammFeatures ($typename, $path, $prefix, $output) {
  $filter='<Filter xmlns="http://www.opengis.net/fes/2.0" xmlns:base="http://inspire.ec.europa.eu/schemas/base/3.3" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:ad="http://inspire.ec.europa.eu/schemas/ad/4.0"><PropertyIsLike wildCard="*" singleChar="?" escapeChar="!"><ValueReference>'+ $path +'</ValueReference><Literal>'+ $prefix +'ThoroughfareName_05915000*</Literal></PropertyIsLike></Filter>'
  $url=$base+$typename+'&SRSNAME=urn:ogc:def:crs:EPSG::4326&FILTER='+[uri]::EscapeDataString($filter)
  $hits=Invoke-RestMethod -Uri ($url+'&RESULTTYPE=hits') -TimeoutSec 60
  $count=$hits.FeatureCollection.numberMatched
  if (!$count) {throw 'Expected feature count missing'}
  Write-Output "Expected $typename features: $count"
  Invoke-WebRequest -Uri $url -TimeoutSec 180 -OutFile $output
  $head=Get-Content $output -TotalCount 2
  if ($head[1] -notlike '*numberReturned="*') { throw 'Missing feature response.' }
  # WFS can serialize duplicate street references as links. Addresses must be complete.
  if ($typename -eq 'Address' -and $head[1] -notlike ('*numberReturned="'+$count+'"*')) {
    throw 'Address response incomplete. Check server limits before rebuilding.'
  }
}
Save-HammFeatures 'ThoroughfareName' 'ad:inspireId/base:Identifier/base:localId' '' 'hamm-streets.xml'
Save-HammFeatures 'Address' 'ad:component/@xlink:href' '*' 'hamm-addresses.xml'
Get-Item hamm-*.xml | Select-Object Name,Length
