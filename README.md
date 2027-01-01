# Thermostat Schedule Editor

Card per la dashboard di Home Assistant che permette di modificare le programmazioni settimanali di termostati e valvole termostatiche direttamente da interfaccia grafica, invece di scrivere a mano le stringhe nelle entità `text` o `input_text`.

Supporta:

- Termostati generici: `HH:mm/TT.T°C`
- Sonoff TRVZB: `HH:mm/TT.T`
- Sonoff TP-WGZBA: `HH:mm/TT.T` (fino a 12 fasce al giorno)

![Screenshot](docs/screenshot.png)

## Funzioni

- Un programma (tab) per ogni giorno o gruppo di giorni
- Fasce orarie e temperature modificabili, anche con orari ripetuti
- Grafico dell'andamento delle 24 ore, che si aggiorna mentre modifichi
- Conferma prima di eliminare una fascia
- Controlli su orari, intervallo e passo delle temperature prima del salvataggio
- Avviso se l'entità viene modificata da altri mentre hai modifiche non salvate
- Layout compatto, pensato anche per lo smartphone

## Installazione dal Marketplace (Home Assistant 2026.11 o successivo)

[![Apri il repository nel Marketplace di Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=snclab&repository=thermostat-schedule-editor&category=plugin)

1. Premi il pulsante qui sopra per aprire direttamente **Thermostat Schedule Editor** nel Marketplace del tuo Home Assistant.
2. Se è la prima volta che aggiungi un repository personalizzato, Home Assistant chiede di collegare GitHub: segui il codice e il link che mostra e approva l'accesso. Serve solo per leggere informazioni pubbliche.
3. Premi **Scarica** e ricarica il browser (hard refresh). Se usi l'app per smartphone, svuota la cache dell'app.

In alternativa, apri **Impostazioni, Marketplace**, scegli **Aggiungi da link** e inserisci `https://github.com/snclab/thermostat-schedule-editor` (va bene anche `snclab/thermostat-schedule-editor`).

Il Marketplace aggiunge la risorsa alla dashboard in automatico. Se non la trovi tra le risorse (per esempio con una dashboard in modalità YAML), aggiungila a mano:

```yaml
lovelace:
  resources:
    - url: /local/community/thermostat-schedule-editor/thermostat-schedule-editor.js
      type: module
```

## Installazione con HACS (versioni precedenti di Home Assistant)

1. In **HACS** apri il menu in alto a destra, **Repository personalizzati**.
2. Incolla `https://github.com/snclab/thermostat-schedule-editor`, scegli la categoria **Dashboard** e premi **Aggiungi**.
3. Cerca **Thermostat Schedule Editor**, premi **Scarica** e fai un hard refresh.

## Installazione manuale

1. Copia `dist/thermostat-schedule-editor.js` in `/config/www/thermostat-schedule-editor/`.
2. In **Impostazioni, Dashboard, menu a tre puntini, Risorse** aggiungi:
   - URL: `/local/thermostat-schedule-editor/thermostat-schedule-editor.js`
   - Tipo: **Modulo JavaScript**

## Configurazione

```yaml
type: custom:thermostat-schedule-editor
title: Programmazione riscaldamento
programs:
  - name: Lunedì
    entity: text.termostato_schedule_monday
    format: celsius
  - name: Martedì
    entity: text.termostato_schedule_tuesday
    format: celsius
```

### Opzioni della card

| Opzione | Tipo | Predefinito | Descrizione |
|---|---|---|---|
| `title` | testo | `Programmazione riscaldamento` | Titolo della card |
| `programs` | elenco | obbligatorio | Un elemento per ogni programma (tab) |
| `min_temp` | numero | `5` | Temperatura minima consentita |
| `max_temp` | numero | `30` | Temperatura massima consentita |
| `step` | numero | `0.5` | Passo delle temperature |
| `max_slots` | numero | `6` | Numero massimo di fasce per programma |
| `default_temp` | numero | `20` | Temperatura di una fascia appena aggiunta |

### Opzioni di ogni programma

| Opzione | Tipo | Descrizione |
|---|---|---|
| `entity` | testo | **Obbligatorio.** Entità `text.*` o `input_text.*` che contiene la programmazione |
| `name` | testo | Nome mostrato nella tab |
| `format` | `celsius`, `trvzb`, `tpwgzba` | Formato di salvataggio. Se omesso viene rilevato dal contenuto attuale dell'entità |
| `service` | testo | Servizio usato per salvare. Predefinito `text.set_value` per le entità `text.*`, altrimenti `input_text.set_value` |
| `min_temp`, `max_temp`, `step`, `max_slots`, `default_temp` | numero | Sovrascrivono i valori della card per questo programma |

Formati:

| `format` | Esempio salvato |
|---|---|
| `celsius` | `00:00/18.0°C 06:30/21.0°C` |
| `trvzb` | `00:00/18 06:30/21` |
| `tpwgzba` | `00:00/18 06:30/21` (limite predefinito di 12 fasce) |

Con `trvzb` e `tpwgzba` deve esserci una fascia alle `00:00`.

### Esempio per 7 giorni con Sonoff TP-WGZBA

SonOff TPWGZBA
```yaml
type: custom:thermostat-schedule-editor
title: Programmazione riscaldamento
min_temp: 5
max_temp: 30
step: 0.5
programs:
  - name: Lunedì
    entity: text.tpwgzba_schedule_monday
    format: tpwgzba
  - name: Martedì
    entity: text.tpwgzba_schedule_tuesday
    format: tpwgzba
  - name: Mercoledì
    entity: text.tpwgzba_schedule_wednesday
    format: tpwgzba
  - name: Giovedì
    entity: text.tpwgzba_schedule_thursday
    format: tpwgzba
  - name: Venerdì
    entity: text.tpwgzba_schedule_friday
    format: tpwgzba
  - name: Sabato
    entity: text.tpwgzba_schedule_saturday
    format: tpwgzba
  - name: Domenica
    entity: text.tpwgzba_schedule_sunday
    format: tpwgzba
holiday:
  enabled_entity: switch.termostato_holiday_enabled
  temperature_entity: number.termostato_holiday_target_temperature
  start_entity: text.termostato_holiday_start_time
  end_entity: text.termostato_holiday_end_time
```

SonOff TRVZB

```yaml
type: custom:thermostat-schedule-editor
title: Cronotermostato Salone
programs:
  - name: Lunedì
    entity: text.trvzb_weekly_schedule_monday
    format: trvzb
    min_temp: 4
    max_temp: 35
    step: 0.5
    max_slots: 6
  - name: Martedì
    entity: text.trvzb_weekly_schedule_tuesday
    format: trvzb
    min_temp: 4
    max_temp: 35
    step: 0.5
    max_slots: 6
  - name: Mercoledì
    entity: text.trvzb_weekly_schedule_wednesday
    format: trvzb
    min_temp: 4
    max_temp: 35
    step: 0.5
    max_slots: 6
  - name: Giovedì
    entity: text.trvzb_weekly_schedule_thursday
    format: trvzb
    min_temp: 4
    max_temp: 35
    step: 0.5
    max_slots: 6
  - name: Venerdì
    entity: text.trvzb_weekly_schedule_friday
    format: trvzb
    min_temp: 4
    max_temp: 35
    step: 0.5
    max_slots: 6
  - name: Sabato
    entity: text.trvzb_weekly_schedule_saturday
    format: trvzb
    min_temp: 4
    max_temp: 35
    step: 0.5
    max_slots: 6
  - name: Domenica
    entity: text.trvzb_weekly_schedule_sunday
    format: trvzb
    min_temp: 4
    max_temp: 35
    step: 0.5
    max_slots: 6
```

Termostato Generico

```yaml
type: custom:thermostat-schedule-editor
title: Cronotermostato Salone
programs:
  - name: Lunedì
    entity: text.thermostat_weekly_schedule_monday
  - name: Martedì
    entity: text.thermostat_weekly_schedule_tuesday
  - name: Mercoledì
    entity: text.thermostat_weekly_schedule_wednesday
  - name: Giovedì
    entity: text.thermostat_weekly_schedule_thursday
  - name: Venerdì
    entity: text.thermostat_weekly_schedule_friday
  - name: Sabato
    entity: text.thermostat_weekly_schedule_saturday
  - name: Domenica
    entity: text.thermostat_weekly_schedule_sunday
```


Sostituisci i nomi delle entità con quelli presenti nella tua installazione.

## Risoluzione dei problemi

- **La card non compare nell'elenco o dice "Custom element doesn't exist"**: controlla che la risorsa sia presente tra le risorse della dashboard e fai un hard refresh.
- **Dopo un aggiornamento vedo ancora la versione vecchia**: svuota la cache del browser o dell'app.
- **Non riesco a salvare**: leggi il messaggio rosso sopra le fasce, indica quale valore non è valido.

## Licenza

MIT
