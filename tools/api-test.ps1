# api-test.ps1 — test complet de l'API v2 (roles, users, backup, rate-limit, catalogue, commande)
# Usage : powershell -ExecutionPolicy Bypass -File tools\api-test.ps1
$base = 'http://localhost:8080'
$pass = 0
$fail = 0
function Check($name, $cond) {
  if ($cond) { $script:pass++; Write-Host "[OK]   $name" -ForegroundColor Green }
  else { $script:fail++; Write-Host "[FAIL] $name" -ForegroundColor Red }
}

# 1. login admin
$login = Invoke-RestMethod -Method Post -Uri "$base/api/login" -ContentType 'application/json' -Body '{"username":"admin","password":"123456"}'
Check 'login admin (role admin)' ($login.ok -and $login.user -eq 'admin' -and $login.role -eq 'admin')
$token = $login.token
$H = @{ 'Authorization' = "Bearer $token" }

# 2. data read
$data = Invoke-RestMethod -Method Get -Uri "$base/api/data" -Headers $H
Check 'GET /api/data' ($data.ok -and $data.data.categories.Count -gt 0 -and $data.data.products.Count -gt 0)

# 3. users list (admin)
$users = Invoke-RestMethod -Method Get -Uri "$base/api/users" -Headers $H
Check 'GET /api/users = 4 comptes' ($users.ok -and $users.users.Count -ge 4)

# 4. create user viewer
$cu = Invoke-RestMethod -Method Post -Uri "$base/api/users" -Headers $H -ContentType 'application/json' -Body '{"username":"testviewer","password":"test1234","role":"viewer"}'
Check 'POST /api/users (creation)' ($cu.ok)

# 5. login as viewer
$lv = Invoke-RestMethod -Method Post -Uri "$base/api/login" -ContentType 'application/json' -Body '{"username":"testviewer","password":"test1234"}'
Check 'login testviewer (role viewer)' ($lv.ok -and $lv.role -eq 'viewer')
$vH = @{ 'Authorization' = "Bearer $($lv.token)" }

# 6. viewer cannot write data
try {
  Invoke-RestMethod -Method Put -Uri "$base/api/data" -Headers $vH -ContentType 'application/json' -Body '{"categories":[],"products":[],"orders":[]}' | Out-Null
  Check 'viewer PUT /api/data refuse (403)' $false
} catch { Check 'viewer PUT /api/data refuse (403)' ($_.Exception.Response.StatusCode.value__ -eq 403) }

# 7. viewer cannot list users
try {
  Invoke-RestMethod -Method Get -Uri "$base/api/users" -Headers $vH | Out-Null
  Check 'viewer GET /api/users refuse (403)' $false
} catch { Check 'viewer GET /api/users refuse (403)' ($_.Exception.Response.StatusCode.value__ -eq 403) }

# 8. backup create + list + download
$bk = Invoke-RestMethod -Method Post -Uri "$base/api/backup" -Headers $H
Check 'POST /api/backup' ($bk.ok)
$bl = Invoke-RestMethod -Method Get -Uri "$base/api/backup" -Headers $H
Check 'GET /api/backup (liste)' ($bl.ok -and $bl.backups.Count -ge 2)
$name = $bl.backups[0].name
$dl = Invoke-WebRequest -Uri "$base/api/backup/download?name=$name&token=$token" -Headers $H -UseBasicParsing
Check 'GET /api/backup/download (200, >1KB)' ($dl.StatusCode -eq 200 -and $dl.RawContentLength -gt 1024)

# 9. catalogue public (sans auth)
$cat = Invoke-RestMethod -Method Get -Uri "$base/api/catalog"
Check 'GET /api/catalog (public)' ($cat.ok -and $cat.products.Count -gt 0)

# 10. commande publique + décrément automatique du stock (Lot C)
$stockBefore = ($cat.products | Where-Object { $_.id -eq 'p0003' }).stock
$order = Invoke-RestMethod -Method Post -Uri "$base/api/order" -ContentType 'application/json' -Body '{"customer":"Nkwemi Test","phone":"690123456","address":"Douala","payment":"momo","items":[{"id":"p0003","name":"Mechanical Keyboard RGB","price":429,"qty":2}]}'
Check 'POST /api/order (vitrine)' ($order.ok -and $order.order.id)
$catAfter = Invoke-RestMethod -Method Get -Uri "$base/api/catalog"
$stockAfter = ($catAfter.products | Where-Object { $_.id -eq 'p0003' }).stock
Check 'stock décrémenté automatiquement (-2)' ($stockAfter -eq ($stockBefore - 2))

# 10b. rupture de stock : la commande est refusée proprement
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/order" -ContentType 'application/json' -Body '{"customer":"Nkwemi Test","phone":"690123456","address":"Douala","payment":"cash","items":[{"id":"p0004","name":"4K Action Camera","price":1799,"qty":99999}]}' | Out-Null
  Check 'commande refusée si stock insuffisant (400)' $false
} catch { Check 'commande refusée si stock insuffisant (400)' ($_.Exception.Response.StatusCode.value__ -eq 400) }
$stockSame = ((Invoke-RestMethod -Method Get -Uri "$base/api/catalog").products | Where-Object { $_.id -eq 'p0004' }).stock
Check 'stock inchangé après commande refusée' ($stockSame -eq ($cat.products | Where-Object { $_.id -eq 'p0004' }).stock)

# 10c. paiement Mobile Money (Lot C — passerelle simulée, prête à brancher)
$pay = Invoke-RestMethod -Method Post -Uri "$base/api/pay" -ContentType 'application/json' -Body ('{"orderId":"' + $order.order.id + '","method":"momo","phone":"690123456"}')
Check 'POST /api/pay (référence PAY-…)' ($pay.ok -and $pay.ref -match '^PAY-\d{4}-\d{6}$')
Check 'commande marquée paid + référence' ($pay.order.status -eq 'paid' -and $pay.order.paymentRef -eq $pay.ref)
$pay2 = Invoke-RestMethod -Method Post -Uri "$base/api/pay" -ContentType 'application/json' -Body ('{"orderId":"' + $order.order.id + '","method":"momo","phone":"690123456"}')
Check 'paiement idempotent (même référence)' ($pay2.ok -and $pay2.ref -eq $pay.ref)
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/pay" -ContentType 'application/json' -Body '{"orderId":"DD99999999","method":"momo"}' | Out-Null
  Check 'paiement commande inconnue -> 404' $false
} catch { Check 'paiement commande inconnue -> 404' ($_.Exception.Response.StatusCode.value__ -eq 404) }

# 10d. comptes clients (Lot D) : inscription → e-mail de vérification → connexion → livraison
$reg = Invoke-RestMethod -Method Post -Uri "$base/api/auth/register" -ContentType 'application/json' -Body '{"name":"Client Compte","email":"client@example.com","phone":"690777001","address":"Bafoussam","password":"secret123"}'
Check 'POST /api/auth/register' ($reg.ok -and $reg.account.email -eq 'client@example.com' -and $reg.account.verified -eq $false)
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/auth/register" -ContentType 'application/json' -Body '{"name":"Autre","email":"client@example.com","phone":"690777002","address":"X","password":"secret123"}' | Out-Null
  Check 'e-mail déjà utilisé refusé (409)' $false
} catch { Check 'e-mail déjà utilisé refusé (409)' ($_.Exception.Response.StatusCode.value__ -eq 409) }
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/auth/register" -ContentType 'application/json' -Body '{"name":"Autre","email":"autre@example.com","phone":"690777001","address":"X","password":"secret123"}' | Out-Null
  Check 'téléphone déjà utilisé refusé (409)' $false
} catch { Check 'téléphone déjà utilisé refusé (409)' ($_.Exception.Response.StatusCode.value__ -eq 409) }
try {
  $l1 = Invoke-RestMethod -Method Post -Uri "$base/api/auth/login" -ContentType 'application/json' -Body '{"email":"client@example.com","password":"secret123"}'
  Check 'login avant vérification -> not-verified' ($l1.reason -eq 'not-verified')
} catch { Check 'login avant vérification -> not-verified (401)' ($_.Exception.Response.StatusCode.value__ -eq 401) }
$emA = Invoke-RestMethod -Method Get -Uri "$base/api/emails" -Headers $H
$vm = @($emA.emails | Where-Object { $_.type -eq 'verify-email' -and $_.to -like '*client@example.com*' })[0]
$vcode = ([regex]::Match($vm.body, '\d{6}')).Value
Check 'e-mail de vérification envoyé (code 6 chiffres)' ($vm -and $vcode.Length -eq 6)
$vz = Invoke-RestMethod -Method Post -Uri "$base/api/auth/verify" -ContentType 'application/json' -Body ('{"email":"client@example.com","code":"' + $vcode + '"}')
Check 'POST /api/auth/verify (code valide + token)' ($vz.ok -and $vz.token)
$clH = @{ 'Authorization' = "Bearer $($vz.token)" }
$me = Invoke-RestMethod -Method Get -Uri "$base/api/auth/me" -Headers $clH
Check 'GET /api/auth/me (compte + historique)' ($me.ok -and $me.account.email -eq 'client@example.com')
$lg = Invoke-RestMethod -Method Post -Uri "$base/api/auth/login" -ContentType 'application/json' -Body '{"email":"client@example.com","password":"secret123"}'
Check 'login après vérification -> token (compte mémorisé)' ($lg.ok -and $lg.token)
$co = Invoke-RestMethod -Method Post -Uri "$base/api/order" -ContentType 'application/json' -Body '{"customer":"Client Compte","phone":"690777001","address":"Bafoussam","payment":"momo","items":[{"id":"p0006","name":"Robot Vacuum Cleaner","price":2499,"qty":1}]}'
$cp = Invoke-RestMethod -Method Post -Uri "$base/api/pay" -ContentType 'application/json' -Body ('{"orderId":"' + $co.order.id + '","method":"momo","phone":"690777001"}')
Check 'commande client + paiement' ($co.ok -and $cp.ok)
$dv = Invoke-RestMethod -Method Post -Uri "$base/api/auth/confirm-delivery" -Headers $clH -ContentType 'application/json' -Body ('{"orderId":"' + $co.order.id + '"}')
Check 'client confirme la livraison -> delivered' ($dv.ok -and $dv.order.status -eq 'delivered')
$lo = Invoke-RestMethod -Method Post -Uri "$base/api/auth/logout" -Headers $clH -ContentType 'application/json' -Body '{}'
Check 'POST /api/auth/logout' ($lo.ok)
try {
  Invoke-RestMethod -Method Get -Uri "$base/api/auth/me" -Headers $clH | Out-Null
  Check 'session révoquée après logout (401)' $false
} catch { Check 'session révoquée après logout (401)' ($_.Exception.Response.StatusCode.value__ -eq 401) }

# 11. cashier peut changer le statut
$lc = Invoke-RestMethod -Method Post -Uri "$base/api/login" -ContentType 'application/json' -Body '{"username":"cashier","password":"cashier123"}'
$cH = @{ 'Authorization' = "Bearer $($lc.token)" }
$patch = Invoke-RestMethod -Method Patch -Uri "$base/api/order" -Headers $cH -ContentType 'application/json' -Body ('{"id":"' + $order.order.id + '","status":"paid"}')
Check 'cashier PATCH /api/order (statut)' ($patch.ok)

# 12. cashier cannot create users
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/users" -Headers $cH -ContentType 'application/json' -Body '{"username":"x","password":"123456","role":"viewer"}' | Out-Null
  Check 'cashier POST /api/users refuse (403)' $false
} catch { Check 'cashier POST /api/users refuse (403)' ($_.Exception.Response.StatusCode.value__ -eq 403) }

# 12b. securite : en-tetes HTTP (OWASP) sur les pages et l'API
$hdr = Invoke-WebRequest -Uri "$base/login.html" -UseBasicParsing
Check 'CSP + X-Frame-Options + Referrer-Policy' (
  ($hdr.Headers['Content-Security-Policy'] -match "frame-ancestors 'none'") -and
  $hdr.Headers['X-Frame-Options'] -eq 'DENY' -and
  $hdr.Headers['Referrer-Policy'] -eq 'same-origin' -and
  $hdr.Headers['X-Content-Type-Options'] -eq 'nosniff'
)

# 12c. 2FA TOTP : cycle complet (activation, login 2 etapes, desactivation)
$st2 = Invoke-RestMethod -Method Get -Uri "$base/api/2fa/status" -Headers $H
Check 'GET /api/2fa/status (desactive)' ($st2.ok -and $st2.enabled -eq $false)
$su2 = Invoke-RestMethod -Method Post -Uri "$base/api/2fa/setup" -Headers $H -ContentType 'application/json' -Body '{}'
Check 'POST /api/2fa/setup (secret base32)' ($su2.ok -and $su2.secret.Length -ge 16)
$secret2 = $su2.secret
$code2 = (& node --no-warnings -e "const t=require('./totp');console.log(t.totp(process.argv[1]))" $secret2).Trim()
$en2 = Invoke-RestMethod -Method Post -Uri "$base/api/2fa/enable" -Headers $H -ContentType 'application/json' -Body (@{secret=$secret2; code=$code2} | ConvertTo-Json)
Check 'POST /api/2fa/enable (code valide)' ($en2.ok)
$n2 = Invoke-RestMethod -Method Post -Uri "$base/api/login" -ContentType 'application/json' -Body '{"username":"admin","password":"123456"}'
Check 'login sans code -> 2fa-required' ($n2.reason -eq '2fa-required')
$b2 = Invoke-RestMethod -Method Post -Uri "$base/api/login" -ContentType 'application/json' -Body '{"username":"admin","password":"123456","code":"000000"}'
Check 'login mauvais code -> 2fa-bad' ($b2.reason -eq '2fa-bad')
$code3 = (& node --no-warnings -e "const t=require('./totp');console.log(t.totp(process.argv[1]))" $secret2).Trim()
$g2 = Invoke-RestMethod -Method Post -Uri "$base/api/login" -ContentType 'application/json' -Body (@{username='admin'; password='123456'; code=$code3} | ConvertTo-Json)
Check 'login avec bon code -> token' ($g2.ok -and $g2.token)
$code4 = (& node --no-warnings -e "const t=require('./totp');console.log(t.totp(process.argv[1]))" $secret2).Trim()
$d2 = Invoke-RestMethod -Method Post -Uri "$base/api/2fa/disable" -Headers $H -ContentType 'application/json' -Body (@{code=$code4} | ConvertTo-Json)
Check 'POST /api/2fa/disable (code valide)' ($d2.ok)
$st3 = Invoke-RestMethod -Method Get -Uri "$base/api/2fa/status" -Headers $H
Check '2FA desactive a la fin du cycle' ($st3.ok -and $st3.enabled -eq $false)

# 12d. journalisation fichier (compliance)
$logfiles = @(Get-ChildItem (Join-Path $PSScriptRoot '..\data\logs') -Filter 'audit-*.log' -ErrorAction SilentlyContinue)
Check 'journal audit fichier (data/logs/audit-*.log)' ($logfiles.Count -ge 1 -and $logfiles[0].Length -gt 0)

# 13. rate-limit login (10 essais rapides mauvais mot de passe)
$limited = $false
for ($i = 0; $i -lt 12; $i++) {
  try {
    $r = Invoke-RestMethod -Method Post -Uri "$base/api/login" -ContentType 'application/json' -Body '{"username":"admin","password":"wrong"}'
    if ($r.reason -eq 'rate-limit') { $limited = $true; break }
  } catch {
    if ($_.Exception.Response.StatusCode.value__ -eq 429) { $limited = $true; break }
  }
}
Check 'rate-limit login (429 apres 10 essais/min)' $limited

# 14. nettoyage : suppression du compte de test
$del = Invoke-RestMethod -Method Delete -Uri "$base/api/users" -Headers $H -ContentType 'application/json' -Body '{"username":"testviewer"}'
Check 'DELETE /api/users/testviewer' ($del.ok)

# 15. fichiers sensibles inaccessibles (403)
foreach ($p in @('/data/ecommerce.db', '/server.js', '/db.js', '/data/backups/backup-x.db')) {
  try {
    Invoke-WebRequest -Uri "$base$p" -UseBasicParsing | Out-Null
    Check "403 sur $p" $false
  } catch {
    Check "403 sur $p" ($_.Exception.Response.StatusCode.value__ -eq 403)
  }
}

# 16. parametres entreprise (TVA)
$st = Invoke-RestMethod -Method Get -Uri "$base/api/settings" -Headers $H
Check 'GET /api/settings (TVA 19.25)' ($st.ok -and $st.settings.vatRate -eq 19.25)
$stp = Invoke-RestMethod -Method Put -Uri "$base/api/settings" -Headers $H -ContentType 'application/json' -Body '{"vatRate":19.25,"invoiceCounter":1050,"company":"NKWEMI Store SARL"}'
Check 'PUT /api/settings (admin)' ($stp.ok -and $stp.settings.invoiceCounter -eq 1050)

# 17. clients (CRM)
$cl = Invoke-RestMethod -Method Get -Uri "$base/api/customers" -Headers $H
Check 'GET /api/customers (8 clients seed)' ($cl.ok -and $cl.customers.Count -ge 8)
$cc = Invoke-RestMethod -Method Post -Uri "$base/api/customers" -Headers $H -ContentType 'application/json' -Body '{"name":"Client Test","phone":"690999999","email":"test@example.com","address":"Douala"}'
Check 'POST /api/customers' ($cc.ok -and $cc.customer.id)
$cu = Invoke-RestMethod -Method Put -Uri "$base/api/customers" -Headers $H -ContentType 'application/json' -Body ('{"id":"' + $cc.customer.id + '","name":"Client Test 2","phone":"690999998"}')
Check 'PUT /api/customers' ($cu.ok -and $cu.customer.name -eq 'Client Test 2')

# 18. e-mails (boite d'envoi) — la commande de test a genere une confirmation
$em = Invoke-RestMethod -Method Get -Uri "$base/api/emails" -Headers $H
Check 'GET /api/emails (confirmation generee)' ($em.ok -and $em.emails.Count -ge 1 -and @($em.emails | Where-Object { $_.type -eq 'order-confirm' }).Count -ge 1)
Check 'GET /api/emails (recu de paiement genere)' (@($em.emails | Where-Object { $_.type -eq 'payment-receipt' }).Count -ge 1)

# 19. upload image produit (base64 1x1 PNG)
$png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
$up = Invoke-RestMethod -Method Post -Uri "$base/api/upload" -Headers $H -ContentType 'application/json' -Body ('{"data":"' + $png + '"}')
Check 'POST /api/upload (image)' ($up.ok -and $up.url)
$img = Invoke-WebRequest -Uri ($base + $up.url) -UseBasicParsing
Check 'GET /data/uploads/*.png (200)' ($img.StatusCode -eq 200 -and $img.RawContentLength -gt 50)

# 20. low-stock alert: remet le premier produit a stock 3 puis sauvegarde
$alldata = Invoke-RestMethod -Method Get -Uri "$base/api/data" -Headers $H
$prods = @($alldata.data.products)
$prods[0].stock = 3
$low = Invoke-RestMethod -Method Put -Uri "$base/api/data" -Headers $H -ContentType 'application/json' -Body (@{ products = $prods } | ConvertTo-Json -Depth 8)
Check 'PUT /api/data (stock 3 accepte)' ($low.ok)
$em2 = Invoke-RestMethod -Method Get -Uri "$base/api/emails" -Headers $H
Check 'e-mail low-stock genere' (@($em2.emails | Where-Object { $_.type -eq 'low-stock' }).Count -ge 1)
$clr = Invoke-RestMethod -Method Delete -Uri "$base/api/emails" -Headers $H -ContentType 'application/json' -Body '{}'
Check 'DELETE /api/emails (vidage)' ($clr.ok)

# 21. nettoyage du client de test
$delt = Invoke-RestMethod -Method Delete -Uri "$base/api/customers" -Headers $H -ContentType 'application/json' -Body ('{"id":"' + $cc.customer.id + '"}')
Check 'DELETE /api/customers' ($delt.ok)

Write-Host ""
Write-Host "Resultat : $pass OK / $fail FAIL" -ForegroundColor $(if ($fail -eq 0) { 'Green' } else { 'Red' })
if ($fail -gt 0) { exit 1 }
