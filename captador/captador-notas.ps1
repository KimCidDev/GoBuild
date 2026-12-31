<#
  Captador de notas da Go! Build
  Busca na SEFAZ as notas emitidas contra o CNPJ da empresa e salva os XMLs numa pasta.
    NF-e  (produtos): serviço nacional NFeDistribuicaoDFe
    NFS-e (serviços): Ambiente de Dados Nacional (padrão nacional)

  O certificado digital (e-CNPJ) NUNCA sai do Windows: o script pede ao próprio Windows para usá-lo.
  Não pede senha, não envia nada para outro lugar, não apaga nem altera notas.

  Uso normal: dois cliques em "Captar notas.cmd".
  Opções:  -DarCiencia   registra a Ciência da Operação, para a SEFAZ liberar o XML completo
                         (só usar depois do OK da Mariana e do contador)
           -Responder    envia à SEFAZ as respostas finais escolhidas no sistema (arquivo respostas-notas.csv)
                         (só depois do OK do contador; pede confirmação antes de enviar)
           -Agendar      liga a busca automática: a cada 2 horas, sozinha, neste computador
           -Desagendar   desliga a busca automática
           -SemServicos  não consulta NFS-e
           -Ambiente Homologacao   ambiente de testes da SEFAZ
#>
param(
  [string]$Cnpj,
  [string]$Pasta,
  [ValidateSet('Producao', 'Homologacao')][string]$Ambiente = 'Producao',
  [switch]$DarCiencia,
  [switch]$Responder,
  [switch]$Agendar,
  [switch]$Desagendar,
  [switch]$Automatico,         # usado pela tarefa agendada: nunca faz pergunta
  [switch]$SemServicos,
  [string]$Simulador,          # só para os testes automatizados
  [int]$MaxLotes = 60
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security -ErrorAction SilentlyContinue
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$UF = '42'                     # Santa Catarina
$NS = 'http://www.portalfiscal.inf.br/nfe'
$TAREFA = 'GoBuild - Buscar notas'
$ESPERA_MIN = 61               # a SEFAZ exige 1 hora entre consultas quando não há nota nova

if (-not $Pasta) { $Pasta = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'GoBuild-Notas' }
if ($Simulador) { $urlDist = "$Simulador/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx"; $urlEvento = "$Simulador/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx"; $urlNfse = "$Simulador/contribuintes/DFe" }
elseif ($Ambiente -eq 'Producao') { $urlDist = 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'; $urlEvento = 'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx'; $urlNfse = 'https://adn.nfse.gov.br/contribuintes/DFe' }
else { $urlDist = 'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'; $urlEvento = 'https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx'; $urlNfse = 'https://adn.producaorestrita.nfse.gov.br/contribuintes/DFe' }
$tpAmb = if ($Ambiente -eq 'Producao') { '1' } else { '2' }

New-Item -ItemType Directory -Force -Path $Pasta | Out-Null
$arqEstado = Join-Path $Pasta "estado-$Ambiente.json"
$arqLog = Join-Path $Pasta 'captador-log.txt'
$pastaXml = Join-Path $Pasta 'XML'          # dentro dela, uma pasta por mês de emissão da nota
New-Item -ItemType Directory -Force -Path $pastaXml | Out-Null
$conta = @{ completas = 0; resumos = 0; eventos = 0; servicos = 0; ciencias = 0; respostas = 0 }

if ((Test-Path $arqLog) -and (Get-Item $arqLog).Length -gt 1MB) { Move-Item -Path $arqLog -Destination "$arqLog.antigo" -Force }
function Dizer([string]$texto, [string]$cor = 'Gray') {
  Write-Host $texto -ForegroundColor $cor
  Add-Content -Path $arqLog -Encoding UTF8 -Value ('{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $texto)
}

# ---------- estado: até onde já buscamos ----------
$estado = @{ cnpj = ''; nfeNSU = 0; nfeProxima = ''; nfseNSU = 0; nfseProxima = ''; pendentes = @(); ciencias = @(); respostas = @() }
if (Test-Path $arqEstado) {
  $lido = Get-Content $arqEstado -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($k in @($estado.Keys)) { if ($null -ne $lido.$k) { $estado[$k] = $lido.$k } }
}
function Salvar-Estado {
  $tmp = "$arqEstado.tmp"
  $estado | ConvertTo-Json | Set-Content -Path $tmp -Encoding UTF8
  Move-Item -Path $tmp -Destination $arqEstado -Force
}
function Ler-Data($v) { if ($v -is [datetime]) { return $v.ToUniversalTime() } if (-not $v) { return [datetime]::MinValue } return [datetime]::Parse($v, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime() }
function Falta-Minutos($v) { return [math]::Ceiling(((Ler-Data $v) - [datetime]::UtcNow).TotalMinutes) }
function Proxima { return [datetime]::UtcNow.AddMinutes($ESPERA_MIN).ToString('o') }

if ($Desagendar) {
  if (Get-ScheduledTask -TaskName $TAREFA -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $TAREFA -Confirm:$false; Dizer 'Busca automática desligada.' 'Green' }
  else { Dizer 'A busca automática já estava desligada.' 'Yellow' }
  exit 0
}

# ---------- CNPJ e certificado ----------
if (-not $Cnpj) { $Cnpj = $estado.cnpj }
if (-not $Cnpj -and $Automatico) { Dizer 'Busca automática sem CNPJ: rode uma vez o "Captar notas".' 'Red'; exit 2 }
if (-not $Cnpj) { $Cnpj = Read-Host 'CNPJ da empresa' }
$Cnpj = ($Cnpj.ToUpper() -replace '[^0-9A-Z]', '')
if ($Cnpj -notmatch '^[0-9A-Z]{12}\d{2}$') { Dizer 'CNPJ inválido. Precisa ter 14 caracteres.' 'Red'; exit 2 }
if ($estado.cnpj -and $estado.cnpj -ne $Cnpj) { Dizer "Esta pasta já é usada pelo CNPJ $($estado.cnpj). Use outra pasta (-Pasta) para outro CNPJ." 'Red'; exit 2 }
$estado.cnpj = $Cnpj

function Achar-Certificado {
  $raiz = $Cnpj.Substring(0, 8); $achados = @()
  foreach ($local in 'CurrentUser', 'LocalMachine') {
    $loja = New-Object Security.Cryptography.X509Certificates.X509Store('My', $local)
    try {
      $loja.Open('ReadOnly')
      foreach ($c in $loja.Certificates) {
        if ($c.HasPrivateKey -and $c.NotBefore -le (Get-Date) -and $c.NotAfter -gt (Get-Date) -and $c.Subject -match "CN=[^,]*:$raiz[0-9A-Z]{4}\d{2}") { $achados += $c }
      }
    } catch { } finally { $loja.Close() }
  }
  return $achados | Sort-Object @{ Expression = { $_.Subject -match $Cnpj }; Descending = $true }, @{ Expression = { $_.NotAfter }; Descending = $true } | Select-Object -First 1
}
$cert = Achar-Certificado
if (-not $cert) {
  Dizer 'Não achei o certificado digital (e-CNPJ) deste CNPJ no Windows, ou ele está vencido.' 'Red'
  Dizer 'Se o certificado é um arquivo .pfx: dê dois cliques nele e siga o assistente do Windows. A senha é digitada só ali.' 'Yellow'
  Dizer 'Se é um token ou cartão: conecte e abra o programa do certificado antes de rodar de novo.' 'Yellow'
  exit 3
}
$dias = [int]($cert.NotAfter - (Get-Date)).TotalDays
Dizer "Certificado encontrado, válido até $($cert.NotAfter.ToString('dd/MM/yyyy'))."
if ($dias -le 30) { Dizer "ATENÇÃO: o certificado vence em $dias dias. Sem ele a busca para." 'Yellow' }

# ---------- comunicação ----------
function Chamar([string]$url, [string]$metodo, [string]$corpo, [string]$tipo) {
  $r = [Net.HttpWebRequest][Net.WebRequest]::Create($url)
  $r.Method = $metodo; $r.Timeout = 90000; $r.UserAgent = 'GoBuild-Captador/1.0'
  [void]$r.ClientCertificates.Add($cert)
  try {
    if ($metodo -eq 'POST') {
      $r.ContentType = $tipo
      $b = [Text.Encoding]::UTF8.GetBytes($corpo); $r.ContentLength = $b.Length
      $s = $r.GetRequestStream(); $s.Write($b, 0, $b.Length); $s.Close()
    } else { $r.Accept = 'application/json' }
    $resp = $r.GetResponse()
  } catch {
    $e = $_.Exception; while ($e -and -not ($e -is [Net.WebException])) { $e = $e.InnerException }
    if ($e -and $e.Response) { $resp = $e.Response }
    else {
      $m = "$($_.Exception.Message) $($_.Exception.GetBaseException().Message)"
      if ($m -match 'SSL|TLS|trust|confian|certificate|certificado') { throw "O Windows não conseguiu uma conexão segura com a SEFAZ. Confira se a cadeia da ICP-Brasil está instalada (site do ITI: iti.gov.br). Detalhe: $m" }
      throw "Sem resposta da SEFAZ. Confira a internet e tente mais tarde. Detalhe: $m"
    }
  }
  $leitor = New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)
  $texto = $leitor.ReadToEnd(); $leitor.Close()
  $codigo = [int]$resp.StatusCode; $resp.Close()
  return @{ codigo = $codigo; texto = $texto }
}
function Chamar-Soap([string]$url, [string]$acao, [string]$corpo) {
  $env = '<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>' + $corpo + '</soap12:Body></soap12:Envelope>'
  $r = Chamar $url 'POST' $env "application/soap+xml; charset=utf-8; action=`"$acao`""
  if ($r.codigo -ne 200) { throw "A SEFAZ respondeu com erro $($r.codigo). Tente mais tarde." }
  $x = New-Object Xml.XmlDocument; $x.XmlResolver = $null; $x.LoadXml($r.texto)
  return $x
}
function Valor($no, [string]$nome) { $n = $no.SelectSingleNode(".//*[local-name()='$nome']"); if ($n) { return $n.InnerText } return '' }
function Descompactar([string]$b64) {
  $ent = New-Object IO.MemoryStream(, [Convert]::FromBase64String($b64))
  $gz = New-Object IO.Compression.GZipStream($ent, [IO.Compression.CompressionMode]::Decompress)
  $sai = New-Object IO.MemoryStream; $gz.CopyTo($sai); $gz.Close()
  return , $sai.ToArray()
}
# Grava os bytes exatamente como vieram: mexer no XML quebraria a assinatura da nota.
function Gravar-Xml([byte[]]$bytes, [string]$nome, [string]$mes) {
  $limpo = $nome -replace '[^0-9A-Za-z_-]', ''
  if ($mes -notmatch '^20\d\d-(0[1-9]|1[0-2])$') { $mes = Get-Date -Format 'yyyy-MM' }
  $destino = Join-Path $pastaXml $mes
  New-Item -ItemType Directory -Force -Path $destino | Out-Null
  [IO.File]::WriteAllBytes((Join-Path $destino "$limpo.xml"), $bytes)
}
# Mês de emissão: está na própria chave da NF-e (posições 3 a 6 = AAMM). Na NFS-e, vem do documento.
function Mes-DaChave([string]$ch) { if ($ch -match '^\d\d(\d\d)(\d\d)[0-9A-Z]{38}$') { return "20$($Matches[1])-$($Matches[2])" } return '' }
function Mes-DoDocumento($doc) { foreach ($c in 'dhEmi', 'dhProc', 'DataEmissao') { if ((Valor $doc $c) -match '^(\d{4}-\d{2})') { return $Matches[1] } } return '' }
function Abrir-Xml([byte[]]$bytes) { $x = New-Object Xml.XmlDocument; $x.XmlResolver = $null; $m = New-Object IO.MemoryStream(, $bytes); $x.Load($m); return $x }

# ---------- NF-e ----------
function Buscar-NFe {
  $falta = Falta-Minutos $estado.nfeProxima
  if ($falta -gt 0) { Dizer "NF-e: a SEFAZ pede 1 hora entre consultas. Tente de novo em $falta minuto(s)." 'Yellow'; return }
  Dizer 'Buscando NF-e...'
  for ($i = 0; $i -lt $MaxLotes; $i++) {
    $nsu = ([long]$estado.nfeNSU).ToString('000000000000000')
    $pedido = "<distDFeInt xmlns=`"$NS`" versao=`"1.01`"><tpAmb>$tpAmb</tpAmb><cUFAutor>$UF</cUFAutor><CNPJ>$Cnpj</CNPJ><distNSU><ultNSU>$nsu</ultNSU></distNSU></distDFeInt>"
    $w = "$NS/wsdl/NFeDistribuicaoDFe"
    $x = Chamar-Soap $urlDist "$w/nfeDistDFeInteresse" "<nfeDistDFeInteresse xmlns=`"$w`"><nfeDadosMsg xmlns=`"$w`">$pedido</nfeDadosMsg></nfeDistDFeInteresse>"
    $cStat = Valor $x 'cStat'; $motivo = Valor $x 'xMotivo'
    $ult = Valor $x 'ultNSU'; $max = Valor $x 'maxNSU'
    if ($cStat -eq '137') { if ($ult -and [long]$ult -gt [long]$estado.nfeNSU) { $estado.nfeNSU = [long]$ult }; $estado.nfeProxima = Proxima; Salvar-Estado; break }
    if ($cStat -eq '656') { $estado.nfeProxima = Proxima; Salvar-Estado; Dizer "A SEFAZ bloqueou por 1 hora: consultas demais com este CNPJ. Se o Conta Azul ainda busca notas, ele divide o mesmo limite." 'Yellow'; break }
    if ($cStat -ne '138') { throw "A SEFAZ recusou a consulta: $cStat - $motivo" }
    foreach ($d in $x.SelectNodes("//*[local-name()='docZip']")) {
      $bytes = Descompactar $d.InnerText; $doc = Abrir-Xml $bytes; $tipo = $d.GetAttribute('schema'); $n = $d.GetAttribute('NSU')
      if ($tipo -like 'procNFe*') { $ch = Valor $doc 'chNFe'; Gravar-Xml $bytes "NFe_$ch" (Mes-DaChave $ch); $conta.completas++; $estado.pendentes = @(@($estado.pendentes) | Where-Object { $_ -and $_ -ne $ch }) }
      elseif ($tipo -like 'resNFe*') {
        $ch = Valor $doc 'chNFe'; Gravar-Xml $bytes "Resumo_$ch" (Mes-DaChave $ch); $conta.resumos++
        if ((Valor $doc 'cSitNFe') -eq '1' -and $ch -match '^[0-9A-Z]{44}$' -and @($estado.ciencias) -notcontains $ch -and @($estado.pendentes) -notcontains $ch) { $estado.pendentes = @(@($estado.pendentes) | Where-Object { $_ }) + $ch }
      }
      else { Gravar-Xml $bytes "Evento_$(Valor $doc 'chNFe')_$(Valor $doc 'tpEvento')_$n" (Mes-DaChave (Valor $doc 'chNFe')); $conta.eventos++ }
    }
    $estado.nfeNSU = [long]$ult                       # só avança depois de gravar todos os arquivos do lote
    if ([long]$ult -ge [long]$max) { $estado.nfeProxima = Proxima; Salvar-Estado; break }
    Salvar-Estado; Start-Sleep -Milliseconds $(if ($Simulador) { 50 } else { 2000 })
  }
}

# ---------- Ciência da Operação (opcional) ----------
function Assinar-Evento([string]$xml, [string]$id) {
  $x = New-Object Xml.XmlDocument; $x.PreserveWhitespace = $true; $x.LoadXml($xml)
  $s = New-Object Security.Cryptography.Xml.SignedXml($x)
  $s.SigningKey = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
  $s.SignedInfo.SignatureMethod = 'http://www.w3.org/2000/09/xmldsig#rsa-sha1'      # exigido pelo leiaute da NF-e
  $s.SignedInfo.CanonicalizationMethod = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315'
  $ref = New-Object Security.Cryptography.Xml.Reference("#$id"); $ref.DigestMethod = 'http://www.w3.org/2000/09/xmldsig#sha1'
  $ref.AddTransform((New-Object Security.Cryptography.Xml.XmlDsigEnvelopedSignatureTransform))
  $ref.AddTransform((New-Object Security.Cryptography.Xml.XmlDsigC14NTransform))
  $s.AddReference($ref)
  $ki = New-Object Security.Cryptography.Xml.KeyInfo; $ki.AddClause((New-Object Security.Cryptography.Xml.KeyInfoX509Data($cert))); $s.KeyInfo = $ki
  $s.ComputeSignature()
  [void]$x.DocumentElement.AppendChild($x.ImportNode($s.GetXml(), $true))
  return $x.DocumentElement.OuterXml
}
function Montar-Evento([string]$ch, [string]$tp, [string]$descricao, [string]$justificativa) {
  $id = "ID$tp$($ch)01"; $quando = (Get-Date).AddMinutes(-1).ToString("yyyy-MM-dd'T'HH:mm:sszzz", [Globalization.CultureInfo]::InvariantCulture)
  $just = if ($justificativa) { "<xJust>$([Security.SecurityElement]::Escape($justificativa))</xJust>" } else { '' }
  return Assinar-Evento "<evento xmlns=`"$NS`" versao=`"1.00`"><infEvento Id=`"$id`"><cOrgao>91</cOrgao><tpAmb>$tpAmb</tpAmb><CNPJ>$Cnpj</CNPJ><chNFe>$ch</chNFe><dhEvento>$quando</dhEvento><tpEvento>$tp</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento><detEvento versao=`"1.00`"><descEvento>$descricao</descEvento>$just</detEvento></infEvento></evento>" $id
}
function Enviar-Eventos($eventos) {
  $w = "$NS/wsdl/NFeRecepcaoEvento4"
  return Chamar-Soap $urlEvento "$w/nfeRecepcaoEvento" "<nfeDadosMsg xmlns=`"$w`"><envEvento xmlns=`"$NS`" versao=`"1.00`"><idLote>$(Get-Date -Format 'yyyyMMddHHmmss')</idLote>$($eventos -join '')</envEvento></nfeDadosMsg>"
}
function Registrar-Ciencia {
  $lista = @(@($estado.pendentes) | Where-Object { $_ })
  if (-not $lista.Count) { return }
  if (-not $DarCiencia) { Dizer "$($lista.Count) nota(s) vieram só em resumo. O XML completo depende da Ciência da Operação (veja o LEIA-ME)." 'Yellow'; return }
  Dizer "Registrando ciência de $($lista.Count) nota(s)..."
  for ($i = 0; $i -lt $lista.Count; $i += 20) {
    $lote = @($lista[$i..([math]::Min($i + 19, $lista.Count - 1))])
    $x = Enviar-Eventos @(foreach ($ch in $lote) { Montar-Evento $ch '210210' 'Ciencia da Operacao' '' })
    foreach ($r in $x.SelectNodes("//*[local-name()='retEvento']")) {
      $st = Valor $r 'cStat'; $ch = Valor $r 'chNFe'
      if (@('135', '136', '573') -contains $st) { $estado.ciencias = @(@($estado.ciencias) | Where-Object { $_ }) + $ch; $estado.pendentes = @(@($estado.pendentes) | Where-Object { $_ -ne $ch }); $conta.ciencias++ }   # 573 = já tinha ciência
      elseif (@('596', '650', '651') -contains $st) { $estado.pendentes = @(@($estado.pendentes) | Where-Object { $_ -ne $ch }); Dizer "Sem ciência para $ch : $(Valor $r 'xMotivo')" 'Yellow' }   # fora do prazo, cancelada ou denegada
      else { Dizer "Ciência recusada para $ch : $st - $(Valor $r 'xMotivo')" 'Yellow' }
    }
    if (-not $x.SelectNodes("//*[local-name()='retEvento']").Count) { Dizer "A SEFAZ recusou o lote de ciência: $(Valor $x 'cStat') - $(Valor $x 'xMotivo')" 'Yellow' }
    Salvar-Estado
  }
  if ($conta.ciencias) { Dizer 'O XML completo dessas notas vem na próxima busca, daqui a 1 hora.' }
}

# ---------- Resposta final (opcional): confirmar, desconhecer ou não realizada ----------
# Lê o arquivo que o sistema gera em Notas fiscais > Resposta final à SEFAZ. Nada é enviado sem confirmação digitada.
$RESPOSTAS = @{ '210200' = 'Confirmacao da Operacao'; '210220' = 'Desconhecimento da Operacao'; '210240' = 'Operacao nao Realizada' }
function Enviar-Respostas {
  $locais = @($Pasta, (Join-Path $HOME 'Downloads')) | Where-Object { Test-Path $_ }
  $arq = Get-ChildItem -Path $locais -Filter 'respostas-notas*.csv' -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notlike '*enviadas*' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $arq) { throw 'Não achei o arquivo respostas-notas.csv. No sistema: Notas fiscais > Resposta final à SEFAZ > Baixar respostas.' }
  $feitas = @(@($estado.respostas) | Where-Object { $_ })
  $lista = @(Import-Csv -Path $arq.FullName -Delimiter ';' -Encoding UTF8 | Where-Object { $_.chave -match '^[0-9A-Z]{44}$' -and $RESPOSTAS.ContainsKey("$($_.evento)") -and $feitas -notcontains $_.chave } | Sort-Object chave -Unique)
  $curta = @($lista | Where-Object { $_.evento -eq '210240' -and "$($_.justificativa)".Trim().Length -lt 15 })
  if ($curta.Count) { throw "Há $($curta.Count) nota(s) como 'não aconteceu' sem motivo de pelo menos 15 letras. Corrija no sistema e baixe de novo." }
  if (-not $lista.Count) { Dizer 'Nenhuma resposta nova para enviar.' 'Yellow'; return }
  Dizer "Arquivo: $($arq.Name), de $($arq.LastWriteTime.ToString('dd/MM/yyyy HH:mm'))"
  foreach ($g in ($lista | Group-Object evento)) { Dizer "  $($g.Count) x $($RESPOSTAS[$g.Name])" }
  if (-not $Simulador) {
    Write-Host "São registros fiscais em nome da empresa. Só continue com o OK do contador." -ForegroundColor Yellow
    if ((Read-Host 'Para enviar, digite ENVIAR') -cne 'ENVIAR') { Dizer 'Nada foi enviado.' 'Yellow'; return }
  }
  $recusadas = 0
  for ($i = 0; $i -lt $lista.Count; $i += 20) {
    $lote = @($lista[$i..([math]::Min($i + 19, $lista.Count - 1))])
    $x = Enviar-Eventos @(foreach ($l in $lote) { $j = "$($l.justificativa)".Trim(); Montar-Evento $l.chave "$($l.evento)" $RESPOSTAS["$($l.evento)"] $(if ("$($l.evento)" -eq '210240') { $j } else { '' }) })
    $rets = $x.SelectNodes("//*[local-name()='retEvento']")
    if (-not $rets.Count) { throw "A SEFAZ recusou o lote: $(Valor $x 'cStat') - $(Valor $x 'xMotivo')" }
    foreach ($r in $rets) {
      $st = Valor $r 'cStat'; $ch = Valor $r 'chNFe'
      if (@('135', '136', '573') -contains $st) {   # 573 = essa resposta já estava registrada
        $estado.respostas = @(@($estado.respostas) | Where-Object { $_ }) + $ch; $conta.respostas++
        $tp = "$(@($lote | Where-Object { $_.chave -eq $ch })[0].evento)"; $quando = Valor $r 'dhRegEvento'; if (-not $quando) { $quando = Get-Date -Format "yyyy-MM-dd'T'HH:mm:ss" }
        Gravar-Xml ([Text.Encoding]::UTF8.GetBytes("<?xml version=`"1.0`" encoding=`"UTF-8`"?><procEventoNFe xmlns=`"$NS`" versao=`"1.00`"><retEvento versao=`"1.00`"><infEvento><cStat>$st</cStat><chNFe>$ch</chNFe><tpEvento>$tp</tpEvento><dhRegEvento>$quando</dhRegEvento><nProt>$(Valor $r 'nProt')</nProt></infEvento></retEvento></procEventoNFe>")) "Resposta_$($ch)_$tp" (Mes-DaChave $ch)
      } else { $recusadas++; Dizer "Resposta recusada para $ch : $st - $(Valor $r 'xMotivo')" 'Yellow' }
    }
    Salvar-Estado
  }
  Move-Item -Path $arq.FullName -Destination (Join-Path $Pasta "respostas-notas-enviadas-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv") -Force
  Dizer "$($conta.respostas) resposta(s) registrada(s)$(if ($recusadas) { ", $recusadas recusada(s)" }). No sistema, leia a pasta das notas de novo para atualizar." 'Green'
}

# ---------- NFS-e (padrão nacional) ----------
function Buscar-NFSe {
  $falta = Falta-Minutos $estado.nfseProxima
  if ($falta -gt 0) { Dizer "NFS-e: tente de novo em $falta minuto(s)." 'Yellow'; return }
  Dizer 'Buscando NFS-e...'
  for ($i = 0; $i -lt $MaxLotes; $i++) {
    $r = Chamar "$urlNfse/$([long]$estado.nfseNSU)?cnpjConsulta=$Cnpj&lote=true" 'GET' '' ''
    $j = $null; try { $j = $r.texto | ConvertFrom-Json } catch { }
    $lote = @(); if ($j -and $j.LoteDFe) { $lote = @($j.LoteDFe) }
    if ($r.codigo -eq 429) { Dizer 'O serviço da NFS-e pediu para esperar. Tente de novo em 1 hora.' 'Yellow'; $estado.nfseProxima = Proxima; Salvar-Estado; break }
    if (-not $lote.Count) {
      if ($r.codigo -ne 200 -and $r.codigo -ne 404) { $d = if ($j.Erros) { "$($j.Erros[0].Codigo) $($j.Erros[0].Descricao)" } else { '' }; Dizer "O serviço da NFS-e respondeu com erro $($r.codigo). $d" 'Yellow'; break }
      $estado.nfseProxima = Proxima; Salvar-Estado; break
    }
    $maior = [long]$estado.nfseNSU
    foreach ($d in $lote) {
      $bytes = Descompactar $d.ArquivoXml; $prefixo = if ("$($d.TipoDocumento)" -match 'EVENTO') { 'EventoNFSe' } else { 'NFSe' }
      $mes = try { Mes-DoDocumento (Abrir-Xml $bytes) } catch { '' }
      Gravar-Xml $bytes "$($prefixo)_$($d.ChaveAcesso)$(if ($prefixo -eq 'EventoNFSe') { "_$($d.NSU)" })" $mes
      if ($prefixo -eq 'NFSe') { $conta.servicos++ } else { $conta.eventos++ }
      if ([long]$d.NSU -gt $maior) { $maior = [long]$d.NSU }
    }
    if ($maior -le [long]$estado.nfseNSU) { $estado.nfseProxima = Proxima; Salvar-Estado; break }
    $estado.nfseNSU = $maior; Salvar-Estado; Start-Sleep -Milliseconds $(if ($Simulador) { 50 } else { 2000 })
  }
}

# ---------- busca automática (Agendador de Tarefas do Windows) ----------
# Roda com o usuário que está conectado, porque é dele o certificado. Sem senha guardada. Se o computador estava
# desligado na hora, roda quando voltar. A resposta final das notas nunca é enviada sozinha.
function Ligar-Agenda {
  $programa = Join-Path $Pasta 'captador-notas.ps1'
  if ($PSCommandPath -ne $programa) { Copy-Item -Path $PSCommandPath -Destination $programa -Force; if ($env:OS -eq 'Windows_NT') { Unblock-File -Path $programa } }
  $op = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$programa`" -Automatico -Cnpj $Cnpj -Pasta `"$Pasta`" -Ambiente $Ambiente"
  if ($DarCiencia) { $op += ' -DarCiencia' }
  if ($SemServicos) { $op += ' -SemServicos' }
  $acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $op
  $quando = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(125) -RepetitionInterval (New-TimeSpan -Hours 2)
  $ajuste = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
  [void](Register-ScheduledTask -TaskName $TAREFA -Action $acao -Trigger $quando -Settings $ajuste -Description 'Busca na SEFAZ as notas emitidas contra a empresa e salva os XMLs.' -Force)
  Dizer 'Busca automática LIGADA: a cada 2 horas, enquanto este computador estiver ligado e com este usuário conectado.' 'Green'
  Dizer 'Para desligar: dois cliques em "Desligar busca automatica".'
}

# ---------- execução: um serviço com problema não impede o outro ----------
$falhas = 0
if ($Responder) {
  try { Enviar-Respostas } catch { Dizer $_.Exception.Message 'Red'; Salvar-Estado; exit 1 }
  Salvar-Estado; exit 0
}
try { Buscar-NFe; Registrar-Ciencia } catch { $falhas++; Dizer "NF-e: $($_.Exception.Message)" 'Red' }
if (-not $SemServicos) { try { Buscar-NFSe } catch { $falhas++; Dizer "NFS-e: $($_.Exception.Message)" 'Red' } }
Salvar-Estado
Dizer ''
Dizer "Pronto: $($conta.completas) NF-e completa(s), $($conta.resumos) resumo(s), $($conta.servicos) NFS-e, $($conta.eventos) evento(s)$(if ($conta.ciencias) { ", $($conta.ciencias) ciência(s) registrada(s)" })." 'Green'
Dizer "Pasta: $pastaXml" 'Green'
if ($Agendar) {
  # só liga depois de uma busca sem erro: assim um certificado com problema aparece na hora, e não escondido
  if ($falhas) { Dizer 'A busca automática NÃO foi ligada, porque a busca de agora teve problema. Resolva e tente de novo.' 'Red'; exit 1 }
  try { Ligar-Agenda } catch { Dizer "Não consegui ligar a busca automática: $($_.Exception.Message)" 'Red'; exit 1 }
}
Dizer 'No sistema: Notas fiscais > Ligar a pasta das notas > escolha a pasta acima.'
if ($falhas) { exit 1 }
