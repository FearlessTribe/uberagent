# Instantly ↔ Close (ohne Make)

Cloudflare Worker für die Coldmailing-Syncs Instantly ↔ Close.

| Endpunkt / Trigger | Was es tut |
|---|---|
| `POST /instantly` (`reply_received`) | Reply → Close, **außer** Instantly-Status Not Interested → dann Blacklist, kein warmer Lead |
| `POST /instantly` (`email_opened`) | Open → Close |
| `POST /instantly` (`email_link_clicked`) | Klick → Close |
| `POST /instantly` (`lead_not_interested`) **oder** `POST /close` (`#blacklist` / `#nomail`) | **Blacklist:** Close sperren + Instantly E-Mail/Domain blocken |

Beide Blacklist-Trigger machen dasselbe Ziel: niemand wird doppelt angeschrieben. Instantly-Webhook „Blacklist“ auf dieselbe URL legen wie Reply/Open/Klick.

Zusätzlich: Instantly-Blocklist-Poll → Close (Cron alle 6 Stunden, `BLOCKLIST_CRON=on`).

## Deploy

```bash
cd workers/instantly-close
npm install

# Secrets (einmalig)
npx wrangler secret put CLOSE_API_KEY
npx wrangler secret put INSTANTLY_API_KEY
npx wrangler secret put WEBHOOK_SECRET          # optional, empfohlen
npx wrangler secret put CLOSE_WEBHOOK_SECRET    # Close signature_key (hex)

npx wrangler deploy
```

URL danach z. B. `https://instantly-close.<account>.workers.dev`.

## Übergang (Make → Worker)

Reihenfolge einhalten. Solange Make und Worker dieselbe Richtung bedienen, entstehen doppelte Notizen.

### 1. Worker live, nichts zeigt drauf

Deploy mit `BLOCKLIST_CRON=off`. Instantly und Close zeigen noch auf Make.

### 2. Secrets setzen

Siehe oben. `WEBHOOK_SECRET` ist ein freier String, den du später in Instantly als Header mitschickst.

### 3. Test mit curl (vor dem Umschalten)

Antwort-Test gegen eine Adresse, die in Close als **Datenbank** liegt:

```bash
curl -sS -X POST "https://instantly-close.<sub>.workers.dev/instantly" \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: DEIN_SECRET" \
  -d '{
    "event_type": "reply_received",
    "lead_email": "test@beispiel.de",
    "firstName": "Test",
    "lastName": "Lead",
    "companyName": "Beispiel GmbH",
    "campaign_name": "Cutover-Test"
  }'
```

Erwartung in Close: eine Notiz `#coldmailingreply`, Status von Datenbank → Kalt, kein zweiter Lead. Zweites Event: zweite Notiz, Status bleibt (nicht mehr Datenbank).

### 4. Instantly umhängen, dann Make Reply/Open/Klick aus

1. Instantly → Integrations → Webhooks  
2. URL: `https://instantly-close.<sub>.workers.dev/instantly`  
3. Events: Reply received, Email opened, Email link clicked  
4. Optional Header: `X-Webhook-Secret: DEIN_SECRET`  
5. Speichern, ein echtes Test-Event prüfen  
6. **Danach** in Make die drei Szenarien Reply / Open / Klick ausschalten (oder löschen)

Ein Webhook reicht; der Worker verzweigt über `event_type`.

### 5. Close-Notiz-Webhook umhängen, dann Make „Notiz | #blacklist“ aus

1. Close → Settings → Developer → Webhooks (oder API `POST /api/v1/webhook/`)  
2. URL: `https://instantly-close.<sub>.workers.dev/close`  
3. Event: `activity.note` / `created`  
4. `signature_key` aus der Antwort als Secret `CLOSE_WEBHOOK_SECRET` setzen  
5. Test: Notiz `#blacklist` oder `#nomail` auf einen Lead → Status Sperre, Task, Domain in Instantly-Blocklist  
6. **Danach** Make-Szenario „Notiz \| Close \| #blacklist / #nomail“ aus  

Notizen mit `automatisch:` (vom Poll) lösen diesen Pfad **nicht** erneut aus (bewusst, gegen Schleifen).

### 6. Blocklist-Cron einschalten, Make Blocklist aus

In derselben Minute:

1. In `wrangler.toml`: `BLOCKLIST_CRON = "on"`  
2. `npx wrangler deploy`  
3. Make-Szenario „Instantly Blocklist → Close sperren“ aus

Einmal manuell (auch bei Cron off):

```bash
curl -sS -X POST "https://instantly-close.<sub>.workers.dev/cron/blocklist?force=1" \
  -H "X-Webhook-Secret: DEIN_SECRET"
```

### 7. Make kündigen

Wenn alle fünf Szenarien aus sind und ein paar Tage Events sauber in Close landen: Make-Abo beenden.

## Status-IDs (Vars)

| Var | Bedeutung |
|---|---|
| `STATUS_DATENBANK` | Reply/Open: nur von hier auf Kalt |
| `STATUS_KALT` | Reply/Open Ziel / Reply neuer Lead |
| `STATUS_CLICK_FROM_A/B` → `STATUS_CLICK_TO` | Klick (Make-Export-IDs) |
| `STATUS_BLOCKLIST_POLL` | Instantly→Close Sperre |
| `STATUS_BLOCKLIST_SKIP_A/B` | Poll überschreibt diese nicht |
| `STATUS_BLOCKLIST_NOTE` | Close-Notiz `#blacklist` Ziel |
| `CUSTOM_FIELD_CAMPAIGN` | Kampagnenname auf neuem Lead |
| `TASK_ASSIGNEE_POLL` | Task-Zuweisung beim Poll |

## Was bisher lief (1:1)

- Fake-Mails mit `fake-linkedin` ignorieren  
- Bestehende Leads: Notiz; Status nur unter den genannten Bedingungen  
- Neue Leads: anlegen; Reply mit Kalt; Open/Klick ohne Status  
- Klick neuer Lead: **ohne** Notiztext (wie Make-Export)  
- Telefon + Kampagne nur bei neuem Reply/Open  
- Blocklist-Poll: letzte 3 Tage, max. 100 Einträge  
- Close `#blacklist`: Status + Task + Domain blocken  

## Verbesserungen (noch nicht live)

- Klick-Status-IDs an Reply/Open angleichen (Export nutzt andere IDs)  
- Beim neuen Klick-Lead Notiz `#coldmailingclick` setzen  
- Eine Sperr-Status-ID statt Poll `stat_l8U8…` und Notiz `stat_hSMc…`  
- Blocklist paginieren, 3-Tage-Fenster vergrößern  
- Keine zweite Sperr-Task, wenn schon eine offen ist  
- Opens nicht bei jedem Öffnen neue Notiz  
- Telefon/Kampagne auch bei bestehenden Leads, wenn leer  
