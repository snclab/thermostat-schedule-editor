Changelog

Tutte le modifiche rilevanti di questo progetto sono documentate in questo file.

[0.2.0] - 2027-01-01
Novità
Modalità Holiday. Nuova sezione facoltativa in fondo alla card, attiva solo se nella configurazione è presente il blocco holiday:
interruttore per attivare e disattivare l'Holiday, che agisce subito sull'entità;
riepilogo sempre visibile con stato, date e temperatura target;
pannello a comparsa per modificare data di inizio, data di fine e temperatura target, con selettore nativo di data e ora;
pulsanti Salva Holiday e Ripristina, separati dal salvataggio delle fasce orarie.
Controlli prima del salvataggio dell'Holiday: date valide, fine successiva all'inizio, temperatura entro minimo, massimo e passo (letti dall'entità number oppure dalla configurazione).
Vengono scritti solo i valori modificati e, se l'intervallo viene spostato in avanti, la data di fine viene scritta prima di quella di inizio, per non lasciare sul dispositivo un intervallo incoerente.
Avviso quando le entità Holiday vengono modificate dall'esterno mentre hai modifiche non salvate: la tua bozza non viene sovrascritta.
Avviso e switch disabilitato se un'entità Holiday manca o non è disponibile.
Funziona anche con gli helper di Home Assistant (input_boolean, input_number, input_text), utili per provare la card senza toccare il termostato.
Configurazione
yaml
holiday:
  enabled_entity: switch.termostato_holiday_enabled
  temperature_entity: number.termostato_holiday_target_temperature
  start_entity: text.termostato_holiday_start_time
  end_entity: text.termostato_holiday_end_time

Le quattro entità sono tutte facoltative, ma ne serve almeno una. Con la sola enabled_entity la card mostra un semplice interruttore. Facoltativi anche min_temp, max_temp e step dentro holiday.

Invariato
Le card senza il blocco holiday funzionano esattamente come prima: fasce orarie, grafico delle 24 ore, salvataggio, orari duplicati e conferma di eliminazione non sono cambiati.
[0.1.8]
Novità
Prima versione pubblicata.
Editor delle programmazioni per termostati generici (HH:mm/TT.T°C), Sonoff TRVZB e Sonoff TP-WGZBA (HH:mm/TT.T).
Una tab per ogni programma, grafico dell'andamento delle 24 ore e layout compatto con due fasce per riga sugli schermi stretti.
Orari duplicati consentiti, conferma prima di eliminare una fascia e controlli su orari, temperature e limite di fasce prima del salvataggio.