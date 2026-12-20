---
title: AudioVault redesign UI (direzione B "Reader") — handoff
last_updated: 2026-12-21
---

## Quando usarlo
Riapre il rifacimento dell'interfaccia di AudioVault. Il redesign è implementato su tutto il
frontend e verificato nel browser, ma **non è ancora committato**: si riparte dal commit.

## Il prompt

```text
## Dove sono le cose
- Repository: C:\Users\ajaca\OneDrive\ponte\programmi\python\vargroup\repository\PersonalProjects\AudioVault
  (git, branch `redesign-ui` creato da `main`; tutte le modifiche sono nel working tree, non committate).
- Prima di tutto leggi AudioVault/CLAUDE.md: la sezione "Repo layout > frontend/src" è già aggiornata
  alla nuova struttura (RecordingsPage, RecordDetail = lettore, Player, TagPicker, ui.tsx, lib/tags.ts,
  lib/records.ts…) e non la ripeto qui.
- Mockup approvato dall'utente: AudioVault/docs/redesign-B.html (12 schede: ogni schermata + note).
  AudioVault/docs/redesign-mockups.html = confronto iniziale fra 3 direzioni (A/B/C); scelta la B.
- Script dati finti: AudioVault/docs/redesign-seed.mjs (10 registrazioni, cartelle di tag, contatti,
  1 progetto). Usalo SOLO su un backend usa-e-getta.
- Ambiente: il Node di default (scoop "current") è la 26, ma backend/node_modules (better-sqlite3)
  è compilato per Node 24 → per il backend usa C:\Users\ajaca\scoop\apps\nodejs\24.0.0\node.exe.
  Frontend: `cd frontend && npx tsc --noEmit` e `npm run build` funzionano con il Node di default.
- Backend di prova (mai sui dati veri). index.ts fa dotenv.config() sulla cartella CORRENTE, e la
  radice del repo ha un .env: quindi lancia da una cartella temporanea fuori dal repo, con path assoluti.
  1. In una cartella temporanea crea audio/ con 10 file vuoti dai nomi esatti della lista `plan` in
     docs/redesign-seed.mjs (es. "2026-12-18 11-15-02.mkv"), e data/.
  2. Da quella cartella, con DB_PATH=<tmp>/data/av.db AUDIO_DIR=<tmp>/audio PORT=3000
     LLM_POLL_INTERVAL=9999 TRANSCRIPTION_CRON="0 4 1 1 *", lancia
     `<node24> <repo>/backend/node_modules/tsx/dist/cli.mjs <repo>/backend/src/index.ts` in background.
  3. `<node24> <repo>/docs/redesign-seed.mjs <tmp>/data/av.db` (anche il seed vuole Node 24: carica
     better-sqlite3 da backend/).
  4. `npx vite` in frontend/ da Bash in background (proxy /api → :3000), poi apri http://localhost:5173.
- Non toccare: backend/ e frontend/src/api/ (il redesign è solo interfaccia); l'istanza in produzione
  nell'homelab (dati reali e sensibili).

## Cosa è già stabilito — non riscoprirlo, non contraddirlo
- Direzione scelta dall'utente: B "Reader" (palette calda, brand #9a3412, Newsreader per titoli e testi
  lunghi, Inter per l'interfaccia, JetBrains Mono per nomi file). Font self-hosted (@fontsource-variable/*).
- Decisioni prese in assenza di risposta, l'utente può cambiarle: interfaccia in INGLESE come prima;
  niente tema scuro per ora (i token stanno in frontend/src/index.css); AND fra cartelle intere =
  strada (a): con un gettone-cartella (= una cartella intera messa come filtro nella barra di ricerca)
  il filtro è solo OR e "All" è disattivato con spiegazione. L'alternativa (b), scartata per ora, era
  estendere /api/records per accettare gruppi di tag: è un cambio di backend, va chiesto.
- Tag: due livelli; una "cartella" è un tag radice con figli ed è anche un tag. Filtrare una cartella =
  il frontend manda all'API la cartella + i figli in OR (`expandTokens` in lib/tags.ts).
- Verifiche fatte: `npx tsc --noEmit` pulito; `npm run build` ok (solo l'avviso chunk > 500 kB);
  assert su recordTitle/excerpt/buildTagTree/expandTokens/canUseAllMode passati; giro completo nel
  browser su backend di prova a 1366 e 1024 px: filtri a gettoni, selettore tag, menu azioni, player che
  resta aperto cambiando pagina, clic dal calendario → /recordings/:id, tutte le altre pagine.
- Limiti noti, già detti all'utente (non sono bug da inseguire):
  - "In progress" unisce transcribing+processing (prima filtrabili a parte); /api/stats non li conta,
    il conteggio è total − gli altri stati.
  - Una cartella senza figli, dopo un reload, torna fra i tag sciolti (il backend non distingue).
  - Le schede progetto non mostrano un estratto del report: la lista API non lo restituisce.
  - Rimossi: chiusura/apertura delle cartelle progetto (e la chiave localStorage
    audiovault.projects.collapsedFolders); modifica/elimina contatto in riga (ora nel pannello a destra).
  - Il backend toglie i ":" dai titoli in rinomina ("1:1" → "11"): comportamento preesistente.
- Non verificati: riproduzione di audio vero (i file di prova sono vuoti → "Can't play this file"),
  trascinamento dei tag fatto a mano, generazione reale di riassunti e report (serve una chiave LLM).

Risultati negativi (già provato, non funziona):
- Avviare il backend con il Node 26 di default → ERR_DLOPEN_FAILED (NODE_MODULE_VERSION 137 vs 147).
- Reinstallare le dipendenze in una copia con Node 26 → nessun binario precompilato di better-sqlite3,
  node-gyp fallisce e npm 11 blocca gli script d'installazione. Soluzione: Node 24, già installato.
- preview_start del pannello browser cerca .claude/launch.json nella radice della sessione
  (PersonalProjects), dove non esiste e non va creato: avvia vite da Bash e usa navigate su :5173.
- Anello di focus globale (:focus-visible) anche sugli input → doppio bordo nei campi composti;
  ora gli input sono esclusi (index.css), il focus lo disegna il contenitore.

## Cosa voglio adesso
1. Commit sul branch `redesign-ui` (l'utente l'ha chiesto). Lo stage è a metà (alcuni file aggiunti
   con intent-to-add, altri no): `git add -A frontend CLAUDE.md docs`, controlla con `git status` che
   non entri altro (es. .claude/), rilancia `cd frontend && npx tsc --noEmit`, poi committa. Prefisso
   `feat: …` come nel log; la lingua nel log è mista, usa l'inglese. Niente push senza chiedere.
2. Raccogliere i ritocchi che l'utente trova provando lui il branch (come lo prova lo decide lui:
   chiediglielo se serve) e applicarli uno alla volta, con type-check e prova nel browser sul backend
   di prova.
3. Quando l'utente è soddisfatto: chiedere se fare merge su main o aprire una PR (GitHub canada87,
   mirror Gitea). Release = tag vX.Y.Z (vedi CLAUDE.md), solo su richiesta.

## Regole
- Il redesign non tocca funzionalità: ogni azione esistente deve restare possibile. Se un ritocco
  richiede di cambiare backend o API, fermarsi e chiedere all'utente.
- Confermare con l'utente prima di push, merge, tag di release.
- Testare sempre su un backend usa-e-getta con dati finti, mai sull'istanza reale.
```
