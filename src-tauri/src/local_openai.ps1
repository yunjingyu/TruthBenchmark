[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Net.Http
$handler=[Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect=$false
$handler.UseProxy=$false
$client=[Net.Http.HttpClient]::new($handler)
$client.Timeout=[TimeSpan]::FromSeconds(2)
$client.MaxResponseContentBufferSize=4194304
$apps=@{}
$parents=@{}
$cards=@{}
$gpuByProcess=@{}
foreach($p in Get-CimInstance Win32_Process){
 $parents[$p.ProcessId]=$p.ParentProcessId
 $name=$p.Name -replace '\.exe$',''
 if($name -match '^(llama-server|ollama|lms|LM Studio|koboldcpp|vllm|tabbyAPI|LocalAI|llamafile|ik_llama-server|ogre|basalt)$'){$apps[$p.ProcessId]=$name}
 elseif($name -match '^python(w|[0-9.]*)?$'){
  if($p.CommandLine -match '(?:rit_server|server)\.py.+--engine-bin.+(?:ogre|basalt)\.exe'){$apps[$p.ProcessId]='Basalt'}
  elseif($p.CommandLine -match '(vllm\.entrypoints|llama_cpp\.server|sglang\.launch_server|mlx_lm\.server|text-generation-webui|tabbyAPI)'){$apps[$p.ProcessId]=$Matches[1]}
  elseif($p.CommandLine -match 'unsloth\.exe"?\s+studio\b'){$apps[$p.ProcessId]='Studio'}
 }
}
$smi=Join-Path $env:SystemRoot 'System32/nvidia-smi.exe'
if(Test-Path -LiteralPath $smi){
 try {
  foreach($line in & $smi --query-gpu=uuid,index --format=csv,noheader){
   $parts=$line -split ', ';if($parts.Length -eq 2){$cards[$parts[0]]=[int]$parts[1]}
  }
  foreach($line in & $smi --query-compute-apps=pid,gpu_uuid --format=csv,noheader){
   $parts=$line -split ', ';if($parts.Length -ne 2 -or !$cards.ContainsKey($parts[1])){continue}
   $owner=[uint32]$parts[0]
   if(!$apps.ContainsKey($owner) -or !$parents.ContainsKey($owner)){continue}
   foreach($id0 in @($owner,$parents[$owner])){$gpuByProcess[$id0]=@($gpuByProcess[$id0]) + $cards[$parts[1]]}
  }
 }catch{}
}
$rows=@()
$seen=@{}
foreach($l in Get-NetTCPConnection -State Listen){
 $app=$apps[$l.OwningProcess]
 if(!$app -or $l.LocalAddress -notin @('127.0.0.1','0.0.0.0','::1','::')){continue}
 $hostName=if($l.LocalAddress -eq '::1'){'[::1]'}else{'127.0.0.1'}
 $url="http://${hostName}:$($l.LocalPort)/v1"
 if($seen[$url]){continue}
 try{
  $res=$client.GetAsync("$url/models").GetAwaiter().GetResult()
  $code=[int]$res.StatusCode
  if($code -in 401,403){$rows+=@{app=$app;url=$url;model='';auth=$true};$seen[$url]=1;continue}
  if($code -ne 200){continue}
  $obj=$res.Content.ReadAsStringAsync().GetAwaiter().GetResult()|ConvertFrom-Json
  if($null -eq $obj.data){continue}
  $seen[$url]=1
  foreach($m in $obj.data){
   if(!$m.id -or $m.id -isnot [string] -or $m.id -match '[\x00-\x1f]'){continue}
   $rows+=@{app=$app;url=$url;model=$m.id;auth=$false;context=$m.context_length;gpu=@(($m.basalt.gpu_ids,$gpuByProcess[$l.OwningProcess])|ForEach-Object {$_}|Where-Object { $null -ne $_ }|Sort-Object -Unique);slots=$m.basalt.slots;vision=($m.architecture.input_modalities -contains 'image');efforts=@($m.reasoning.supported_efforts|Where-Object {$_});tools=$m.supports_tools;state=$m.status.value}
  }
  if(!$obj.data.Count){$rows+=@{app=$app;url=$url;model='';auth=$false}}
 }catch{continue}finally{if($res){$res.Dispose();$res=$null}}
}
$client.Dispose()
ConvertTo-Json -InputObject $rows -Depth 5 -Compress
