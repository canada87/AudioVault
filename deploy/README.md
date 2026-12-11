# AudioVault – installazione su una macchina

Tutto lo stack in un solo `docker compose`: l'app AudioVault e il motore di trascrizione
(parakeet.cpp, su CPU). Il riassunto usa un LLM esterno (Gemini o OpenAI).

```
registrazioni (.mp4/.mkv) ──► audiovault ──► parakeet (trascrizione, interno)
                                  │
                                  └────────► Gemini / OpenAI (riassunto, internet)
```

## Requisiti

- Docker con il plugin Compose v2 (`docker compose version`)
- CPU x86_64 o arm64, **almeno 8 GB di RAM** (parakeet ne usa fino a 6)
- ~3 GB di disco per immagini e modello, più lo spazio delle registrazioni
- Accesso a internet: al primo avvio scarica il modello (~941 MB da Hugging Face)
- Una chiave API Gemini o OpenAI

## Avvio

```bash
git clone https://github.com/canada87/AudioVault.git
cd AudioVault/deploy
cp env.example .env        # inserire almeno GEMINI_API_KEY (o OPENAI_API_KEY + LLM_PROVIDER=openai)
docker compose up -d
```

L'immagine di AudioVault viene scaricata già pronta da `ghcr.io/canada87/audiovault`
(amd64 e arm64), alla versione indicata da `AUDIOVAULT_TAG` nel `.env`. Le versioni disponibili
sono le [release del repo](https://github.com/canada87/AudioVault/releases). Per costruirla dal
sorgente invece di scaricarla: `docker compose up -d --build`.

Il primo avvio richiede qualche minuto (download del modello di trascrizione, ~941 MB).
Poi l'interfaccia è su `http://<host>:3000`.

`docker compose ps -a` mostra `parakeet-init` come `Exited (0)`: è corretto, serve solo
a scaricare il modello.

## Uso

- Le registrazioni vanno nella cartella `RECORDINGS_DIR` (default `./recordings`) con il nome
  **`YYYY-MM-DD HH-MM-SS.mp4`** (o `.mkv`), es. `2026-12-11 09-30-00.mp4`. La data/ora del
  record si ricava solo dal nome: file con altri nomi vengono ignorati.
- I file nuovi vengono rilevati subito; quelli già presenti al primo avvio si importano con
  la scansione manuale dalla UI.
- La trascrizione gira ogni notte alle 04:00 (`TRANSCRIPTION_CRON`) e si può lanciare a mano
  dal dettaglio del record. Il riassunto parte da solo dopo la trascrizione, entro
  `LLM_POLL_INTERVAL` minuti, fino a `LLM_DAILY_LIMIT` al giorno.
- Provider, modello, prompt e limiti si cambiano anche da **Settings**. Attenzione: provider,
  modelli e prompt salvati da Settings vincono sul file `.env` ai riavvii successivi.

## Server MCP per Claude (opzionale)

AudioVault espone un endpoint MCP **in sola lettura** su `POST /mcp`, sulla stessa porta della UI:
Claude può cercare registrazioni, leggere trascrizioni e riassunti, progetti, documenti e contatti.

### 1. Attivarlo

Generare un token (almeno 16 caratteri) e metterlo nel `.env`:

```bash
openssl rand -hex 32        # copiare l'output in MCP_TOKEN=...
docker compose up -d        # ricrea il container: un semplice restart non rilegge il .env
```

Senza token, o con meno di 16 caratteri, `/mcp` risponde `503`. Verifica dalla macchina del client
(deve rispondere con un JSON che contiene `"serverInfo"`, non con `401`/`503`):

```bash
curl -s -X POST http://<host>:3000/mcp \
  -H "Authorization: Bearer <MCP_TOKEN>" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"0"}}}'
```

L'URL da usare nei client è `http://<host>:<AUDIOVAULT_PORT>/mcp` (oppure l'`https://…/mcp` del
reverse proxy, se c'è). Deve finire con **`/mcp`**: qualsiasi altro percorso restituisce la pagina
HTML della UI.

### 2a. Claude Code

```bash
claude mcp add --transport http --scope user audiovault http://<host>:3000/mcp \
  --header "Authorization: Bearer <MCP_TOKEN>"
```

Controllo con `claude mcp list` (deve risultare *connected*).

### 2b. Claude Desktop

Usare il **file di configurazione locale**, non *Settings → Connectors*: i connettori personalizzati
vengono contattati dal cloud di Anthropic, quindi non raggiungono un server in LAN o in VPN (e
esporre AudioVault su internet solo per questo non è consigliato). I server locali invece girano sul
PC e usano la sua rete. Funzionano solo in Claude Desktop, non in Cowork né su claude.ai.

1. Installare [Node.js](https://nodejs.org) 18+ sul PC (Claude Desktop avvia il bridge con `npx`).
2. In Claude Desktop: *Settings → Developer → Edit Config* (`%APPDATA%\Claude\claude_desktop_config.json`
   su Windows, `~/Library/Application Support/Claude/claude_desktop_config.json` su macOS) e aggiungere:

   ```json
   {
     "mcpServers": {
       "audiovault": {
         "command": "npx",
         "args": [
           "-y", "mcp-remote", "http://<host>:3000/mcp",
           "--transport", "http-only",
           "--allow-http",
           "--header", "Authorization:${AUDIOVAULT_AUTH}"
         ],
         "env": { "AUDIOVAULT_AUTH": "Bearer <MCP_TOKEN>" }
       }
     }
   }
   ```

   - `--allow-http` serve solo con un URL `http://`; con un reverse proxy HTTPS si toglie.
   - Il token passa da una variabile d'ambiente perché su Windows gli spazi dentro `--header`
     vengono rovinati.
3. Chiudere del tutto Claude Desktop (anche l'icona nella tray) e riaprirlo. `audiovault` deve
   comparire come *running* in *Settings → Developer*; i log sono in `%APPDATA%\Claude\logs\mcp*.log`.

### Strumenti disponibili

`search_recordings`, `get_recordings`, `read_transcript`, `list_tags`, `list_projects`,
`get_project`, `read_document`, `list_contacts`. Sono tutti in sola lettura.

> Chi ha il token legge tutto (trascrizioni, contatti, documenti, note): trattare `MCP_TOKEN`
> come una password. Su `http://` in chiaro il token viaggia leggibile: fuori da LAN/VPN usare HTTPS.

## Dati e backup

| Cosa | Dove |
|---|---|
| Database SQLite + documenti dei progetti | `DATA_DIR` (default `./data`) |
| Registrazioni | `RECORDINGS_DIR` (default `./recordings`) |
| Modello di trascrizione | volume Docker `audiovault_parakeet-models` (riscaricabile) |

Il backup che conta è `DATA_DIR`. Tenerlo su disco locale, **non** su share SMB/NFS
(SQLite in WAL non lo tollera).

## Sicurezza

- **AudioVault non ha login.** Chi raggiunge la porta vede e modifica tutto. Non esporlo
  su internet: solo LAN/VPN, oppure dietro un reverse proxy con autenticazione.
- parakeet non ha autenticazione e per questo non pubblica porte: lo usa solo AudioVault.
- Il file `.env` contiene le chiavi API: non va committato.

## Aggiornare

Cambiare `AUDIOVAULT_TAG` nel `.env` con la nuova versione (o lasciare `latest`), poi:

```bash
git pull                   # aggiorna compose e README
docker compose pull
docker compose up -d
```

`docker compose pull` aggiorna anche parakeet. Il database si aggiorna da solo all'avvio; prima
di un salto di versione conviene comunque una copia di `DATA_DIR`.

## Problemi comuni

- **Trascrizione in errore:** `docker compose logs parakeet` e la pagina *Logs* della UI.
  Se parakeet viene ucciso per memoria, alzare `PARAKEET_MEMORY_LIMIT` o tenere
  `STT_CHUNK_MINUTES=1`.
- **Riassunti fermi:** chiave API mancante o limite giornaliero raggiunto (vedi Settings).
- **Orari sbagliati dei record:** controllare `TZ` nel `.env`.
