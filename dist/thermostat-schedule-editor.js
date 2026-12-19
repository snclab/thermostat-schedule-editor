/* Thermostat Schedule Editor - Home Assistant Lovelace card
 * Versione: vedi THERMOSTAT_SCHEDULE_EDITOR_VERSION qui sotto
 * Supports:
 * - Thermostat: HH:mm/TT.T°C
 * - Sonoff TRVZB: HH:mm/TT.T
 * - Sonoff TP-WGZBA: HH:mm/TT.T (7 programmi giornalieri)
 */

// Unica fonte della versione: modificala solo qui.
const THERMOSTAT_SCHEDULE_EDITOR_VERSION = "0.1.9";

class ThermostatScheduleEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = null;
    this._hass = null;
    this._active = 0;
    this._drafts = {};
    this._lastRaw = {};
    this._signature = null;
    this._message = "";
    this._messageType = "info";
    this._busy = false;
    this._pendingRemove = null; // { key, index } della fascia in attesa di conferma

    // Esc annulla la richiesta di eliminazione
    this.shadowRoot.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this._pendingRemove) {
        this._pendingRemove = null;
        this._render();
      }
    });
  }

  setConfig(config) {
    if (!config || !Array.isArray(config.programs) || config.programs.length === 0) {
      throw new Error("Thermostat Schedule Editor: configura almeno un elemento in programs.");
    }

    config.programs.forEach((p, i) => {
      if (!p.entity) {
        throw new Error(`Thermostat Schedule Editor: manca entity nel programma ${i + 1}.`);
      }
    });

    this._config = {
      title: "Programmazione riscaldamento",
      min_temp: 5,
      max_temp: 30,
      step: 0.5,
      max_slots: 6,
      ...config,
    };

    // Se la configurazione cambia, evita un indice di programma fuori range.
    if (this._active >= this._config.programs.length) {
      this._active = 0;
    }

    this._signature = null;
    this._pendingRemove = null;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;

    const signature = [];

    this._config.programs.forEach((program) => {
      const entity = hass.states[program.entity];

      signature.push(entity ? String(entity.state ?? "") : "\u0000missing");

      if (!entity) return;

      const raw = String(entity.state ?? "").trim();
      const key = program.entity;

      if (this._lastRaw[key] !== raw) {
        this._lastRaw[key] = raw;
        const draft = this._drafts[key];

        if (!draft || !draft.dirty) {
          this._drafts[key] = {
            slots: this._parse(raw),
            dirty: false,
            raw,
            externalChange: false,
            error: "",
          };
        } else if (draft.raw !== raw) {
          draft.externalChange = true;
        }
      }
    });

    // Ridisegna solo se è cambiato qualcosa di rilevante: evita di ricreare
    // la card a ogni aggiornamento di Home Assistant (perdita di focus e scroll).
    const signatureKey = signature.join("\u0001");

    if (signatureKey === this._signature) return;

    // Non ricreare la card mentre l'utente sta modificando un campo.
    const activeElement = this.shadowRoot.activeElement;

    if (activeElement?.matches?.("input[data-field]")) {
      return;
    }

    this._signature = signatureKey;
    this._render();
  }

  getCardSize() {
    return 6;
  }

  // Riconosce entrambi i formati:
  // HH:mm/20
  // HH:mm/20.5
  // HH:mm/20.0°C
  _parse(raw) {
    if (!raw || raw === "unknown" || raw === "unavailable") return [];

    const slots = [];
    const regex = /(\d{1,2}:\d{2})\s*\/\s*(-?\d+(?:[.,]\d+)?)(?:\s*°?\s*C)?/gi;

    let match;

    while ((match = regex.exec(raw)) !== null) {
      slots.push({
        time: this._normalizeTime(match[1]),
        temp: Number(match[2].replace(",", ".")),
      });
    }

    return slots.sort((a, b) => this._minutes(a.time) - this._minutes(b.time));
  }

  _normalizeTime(value) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value);
    if (!m) return value;

    return `${m[1].padStart(2, "0")}:${m[2]}`;
  }

  _minutes(time) {
    const [h, m] = String(time).split(":").map(Number);
    return h * 60 + m;
  }

  _formatMinutes(mins) {
    return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  }

  _key() {
    return this._config.programs[this._active].entity;
  }

  _draft() {
    const key = this._key();

    if (!this._drafts[key]) {
      const raw = String(this._hass?.states?.[key]?.state ?? "").trim();

      this._drafts[key] = {
        slots: this._parse(raw),
        dirty: false,
        raw,
        externalChange: false,
        error: "",
      };
    }

    return this._drafts[key];
  }

  _escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[c]);
  }

  _temp(value) {
    return Number(value).toFixed(1);
  }

  _tone(temp) {
    return temp !== "" && temp !== null && Number(temp) >= 20 ? "warm" : "cool";
  }

  // Determina il formato di salvataggio del programma.
  // celsius  = 20.0°C
  // trvzb    = 20 oppure 20.5
  // tpwgzba  = 20 oppure 20.5
  _format(program) {
    if (program.format) return program.format;

    // Rilevamento automatico dal contenuto dell'entità
    const raw = String(
      this._hass?.states?.[program.entity]?.state ?? ""
    );

    if (/^\s*\d{1,2}:\d{2}\s*\/\s*-?\d+(?:[.,]\d+)?(?:\s|$)/.test(raw)) {
      return "trvzb";
    }

    return "celsius";
  }

  // Limite fasce:
  // - 6 per impostazione predefinita
  // - 12 per TP-WGZBA
  // - personalizzabile tramite max_slots nel singolo programma
  _maxSlots(program) {
    return Number(
      program.max_slots ??
      (this._format(program) === "tpwgzba" ? 12 : this._config.max_slots)
    );
  }

  _serializeTemperature(value, program) {
    const temp = Number(value).toFixed(1);

    if (this._format(program) === "trvzb" || this._format(program) === "tpwgzba") {
      return temp.replace(/\.0$/, "");
    }

    return `${temp}°C`;
  }

  // Stato di disponibilità dell'entità (stringa vuota = tutto ok).
  _status(program) {
    const entityState = this._hass?.states?.[program.entity];

    if (!this._hass) return "Connessione a Home Assistant…";
    if (!entityState) return `Entità non trovata: ${program.entity}`;
    if (entityState.state === "unknown" || entityState.state === "unavailable") {
      return "Entità non disponibile";
    }

    return "";
  }

  _notice(draft, status) {
    if (draft.error) {
      return `<div class="notice error" role="alert">${this._escape(draft.error)}</div>`;
    }

    if (draft.externalChange) {
      return `<div class="notice warning">L'entità è stata modificata esternamente dopo l'ultima lettura. Le modifiche locali non sono state sovrascritte.</div>`;
    }

    if (status) {
      return `<div class="notice warning">${this._escape(status)}</div>`;
    }

    if (this._message) {
      return `<div class="notice ${this._messageType}">${this._escape(this._message)}</div>`;
    }

    return "";
  }

  _timeline(slots) {
    // Ignora le fasce ancora incomplete (orario o temperatura vuoti)
    const valid = slots.filter((s) =>
      /^\d{1,2}:\d{2}$/.test(String(s.time)) &&
      s.temp !== "" &&
      s.temp !== null &&
      Number.isFinite(Number(s.temp))
    );

    if (!valid.length) {
      return `<div class="empty-timeline">Aggiungi almeno una fascia per visualizzare la giornata.</div>`;
    }

    // Il sort è stabile: con orari duplicati vale l'ultima fascia inserita.
    const sorted = [...valid].sort(
      (a, b) => this._minutes(a.time) - this._minutes(b.time)
    );

    const segments = [];
    const first = this._minutes(sorted[0].time);

    if (first > 0) {
      segments.push({
        start: 0,
        end: first,
        temp: sorted[sorted.length - 1].temp,
      });
    }

    sorted.forEach((slot, i) => {
      const start = this._minutes(slot.time);
      const end = i + 1 < sorted.length
        ? this._minutes(sorted[i + 1].time)
        : 1440;

      if (end > start) {
        segments.push({
          start,
          end,
          temp: slot.temp,
        });
      }
    });

    const blocks = segments.map((s) => {
      const width = ((s.end - s.start) / 1440) * 100;
      const tone = this._tone(s.temp);
      const label = `${this._formatMinutes(s.start)}–${s.end >= 1440 ? "24:00" : this._formatMinutes(s.end)} · ${this._temp(s.temp)}°`;

      return `
        <div class="timeline-segment ${tone}" style="width:${width}%" title="${this._escape(label)}">
          ${width >= 7 ? `<span>${this._temp(s.temp)}°</span>` : ""}
        </div>`;
    }).join("");

    return `
      <div class="timeline">${blocks}</div>
      <div class="timeline-hours">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>24:00</span>
      </div>
`;
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;

    const programs = this._config.programs;

    if (this._active >= programs.length) this._active = 0;

    const activeProgram = programs[this._active] || programs[0];

    if (!this._drafts[activeProgram.entity]) {
      const raw = String(
        this._hass?.states?.[activeProgram.entity]?.state ?? ""
      ).trim();

      this._drafts[activeProgram.entity] = {
        slots: this._parse(raw),
        dirty: false,
        raw,
        externalChange: false,
        error: "",
      };
    }

    const draft = this._drafts[activeProgram.entity];

    const minTemp = activeProgram.min_temp ?? this._config.min_temp;
    const maxTemp = activeProgram.max_temp ?? this._config.max_temp;
    const step = activeProgram.step ?? this._config.step;
    const maxSlots = this._maxSlots(activeProgram);

    const status = this._status(activeProgram);

    const manyTabs = programs.length > 4;

    const tabs = programs.map((p, i) => {
      const name = String(p.name || p.entity);
      const short = Array.from(name).slice(0, 3).join("");

      return `
      <button
        class="tab ${i === this._active ? "active" : ""}"
        data-action="program"
        data-index="${i}"
        title="${this._escape(name)}">
        <span class="full">${this._escape(name)}</span><span class="short">${this._escape(short)}</span>
      </button>
    `;
    }).join("");

    const pendingIndex = this._pendingRemove?.key === activeProgram.entity
      ? this._pendingRemove.index
      : -1;

    const rows = draft.slots.map((slot, i) => `
      <div class="slot-row ${i === pendingIndex ? "confirming" : ""}" data-tone="${this._tone(slot.temp)}">
        <div class="slot-main">
          <input
            type="time"
            data-field="time"
            data-index="${i}"
            aria-label="Orario fascia ${i + 1}"
            value="${this._escape(slot.time)}">

          <button
            class="icon-button"
            title="Elimina fascia ${i + 1}"
            data-action="remove"
            data-index="${i}"
            aria-label="Elimina fascia ${i + 1}">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path fill="currentColor" d="M9 3v1H4v2h1v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6h1V4h-5V3H9zm-2 3h10v13H7V6zm2 2v9h2V8H9zm4 0v9h2V8h-2z"/>
            </svg>
          </button>
        </div>

        <div class="temp-input">
          <input
            type="number"
            inputmode="decimal"
            min="${minTemp}"
            max="${maxTemp}"
            step="${step}"
            data-field="temp"
            data-index="${i}"
            aria-label="Temperatura fascia ${i + 1}"
            value="${this._escape(slot.temp)}">
          <b>°C</b>
        </div>

        ${i === pendingIndex ? `
        <div class="confirm" role="alertdialog" aria-label="Conferma eliminazione fascia ${i + 1}">
          <div class="confirm-text">Eliminare la fascia ${i + 1}?</div>
          <div class="confirm-actions">
            <button class="confirm-btn" data-action="remove-cancel">Annulla</button>
            <button class="confirm-btn danger" data-action="remove-confirm" data-index="${i}">Elimina</button>
          </div>
        </div>` : ""}
      </div>
    `).join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          color: var(--primary-text-color);
          font-family: var(--paper-font-body1_-_font-family, Roboto, Noto, sans-serif);
        }

        * {
          box-sizing: border-box;
        }

        ha-card {
          background: var(--ha-card-background, var(--card-background-color));
          color: var(--primary-text-color);
          border-radius: var(--ha-card-border-radius, 12px);
          overflow: hidden;
        }

        button {
          font: inherit;
          cursor: pointer;
        }

        button:focus-visible {
          outline: 2px solid var(--primary-color);
          outline-offset: 2px;
        }

        .wrap {
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        /* Intestazione */
        .header {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .header-icon {
          flex: none;
          width: 36px;
          height: 36px;
          border-radius: 10px;
          display: grid;
          place-items: center;
          background: var(--secondary-background-color);
          color: var(--primary-color);
        }

        .header-text {
          min-width: 0;
        }

        .title {
          font-size: 16px;
          font-weight: 600;
          line-height: 1.25;
        }

        .subtitle {
          font-size: 12px;
          color: var(--secondary-text-color);
          margin-top: 1px;
          overflow-wrap: anywhere;
        }

        /* Selettore programma */
        .tabs {
          display: flex;
          gap: 3px;
          overflow-x: auto;
          padding: 3px;
          border-radius: 12px;
          background: var(--secondary-background-color);
          scrollbar-width: none;
        }

        .tabs::-webkit-scrollbar {
          display: none;
        }

        .tab {
          flex: 1 0 auto;
          border: 0;
          background: transparent;
          color: var(--secondary-text-color);
          border-radius: 9px;
          padding: 6px 12px;
          font-size: 13px;
          font-weight: 500;
          white-space: nowrap;
          transition: background .15s, color .15s;
        }

        .tab:hover {
          color: var(--primary-text-color);
        }

        .tabs-box {
          container-type: inline-size;
        }

        .tab .short {
          display: none;
        }

        /* Molti programmi (es. 7 giorni): tab di larghezza uguale, tutte visibili */
        .tabs[data-many="true"] .tab {
          flex: 1 1 0;
          min-width: 0;
          padding: 6px 4px;
        }

        @container (max-width: 560px) {
          .tabs[data-many="true"] .tab .full {
            display: none;
          }

          .tabs[data-many="true"] .tab .short {
            display: inline;
          }
        }

        .tab.active {
          background: var(--primary-color);
          color: var(--text-primary-color, #fff);
        }

        /* Sezioni */
        .section-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 6px 10px;
          margin-bottom: 8px;
          min-height: 30px;
        }

        .section-left {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .section-title {
          font-size: 14px;
          font-weight: 600;
        }

        .badge {
          font-size: 11px;
          font-weight: 500;
          padding: 1px 8px;
          border-radius: 20px;
          background: var(--secondary-background-color);
          color: var(--secondary-text-color);
        }

        .chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 30px;
          padding: 0 12px;
          border: 1px solid var(--divider-color);
          border-radius: 15px;
          background: transparent;
          color: var(--primary-color);
          font-size: 13px;
          font-weight: 500;
          transition: background .15s;
        }

        .chip:hover:not(:disabled) {
          background: var(--secondary-background-color);
        }

        .chip:disabled {
          opacity: .45;
          cursor: default;
          color: var(--secondary-text-color);
        }

        /* Fasce: 2 per riga, ognuna compatta */
        .slots-box {
          container-type: inline-size;
        }

        .slot-list {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }

        .slot-row {
          --tone: var(--secondary-text-color);
          position: relative;
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 6px;
          padding: 8px 6px 8px 10px;
          border-radius: 10px;
          background: var(--secondary-background-color);
          border-left: 4px solid var(--tone);
          min-width: 0;
        }

        .slot-row[data-tone="warm"] {
          --tone: #d9693f;
        }

        .slot-row[data-tone="cool"] {
          --tone: #4f86c6;
        }

        .slot-main {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 28px;
          align-items: center;
          gap: 4px;
          min-width: 0;
        }

        input {
          width: 100%;
          min-width: 0;
          height: 36px;
          border: 1px solid var(--divider-color);
          border-radius: 8px;
          background: var(--ha-card-background, var(--card-background-color));
          color: var(--primary-text-color);
          padding: 0 8px;
          font: inherit;
          font-size: 15px;
          font-variant-numeric: tabular-nums;
        }

        input:focus {
          outline: 2px solid var(--primary-color);
          outline-offset: 0;
          border-color: transparent;
        }

        .temp-input {
          position: relative;
          margin-right: 4px;
          min-width: 0;
        }

        .temp-input input {
          padding-right: 30px;
        }

        .temp-input b {
          position: absolute;
          right: 9px;
          top: 50%;
          transform: translateY(-50%);
          font-size: 12px;
          font-weight: 500;
          color: var(--secondary-text-color);
          pointer-events: none;
        }

        .icon-button {
          width: 28px;
          height: 32px;
          display: grid;
          place-items: center;
          border: 0;
          border-radius: 8px;
          background: transparent;
          color: var(--secondary-text-color);
          transition: background .15s, color .15s;
        }

        .icon-button:hover {
          background: var(--ha-card-background, var(--card-background-color));
          color: var(--error-color);
        }

        /* Conferma eliminazione */
        .slot-row.confirming .slot-main,
        .slot-row.confirming .temp-input {
          visibility: hidden;
        }

        .confirm {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 6px;
          border-radius: 6px 10px 10px 6px;
          background: var(--secondary-background-color);
          box-shadow: inset 0 0 0 1.5px var(--error-color);
        }

        .confirm-text {
          font-size: 13px;
          font-weight: 500;
          text-align: center;
        }

        .confirm-actions {
          display: flex;
          gap: 6px;
        }

        .confirm-btn {
          height: 30px;
          padding: 0 12px;
          border: 1px solid var(--divider-color);
          border-radius: 8px;
          background: transparent;
          color: var(--primary-text-color);
          font-size: 13px;
          font-weight: 500;
        }

        .confirm-btn.danger {
          background: var(--error-color);
          border-color: var(--error-color);
          color: #fff;
          font-weight: 600;
        }

        /* Se la card è larga: orario, temperatura ed elimina sulla stessa riga */
        @container (min-width: 520px) {
          .slot-list {
            grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
          }

          .slot-row {
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 32px;
            align-items: center;
            gap: 8px;
            padding: 8px 4px 8px 10px;
          }

          .slot-main {
            display: contents;
          }

          .slot-main > input {
            grid-column: 1;
            grid-row: 1;
          }

          .temp-input {
            grid-column: 2;
            grid-row: 1;
            margin-right: 0;
          }

          .icon-button {
            grid-column: 3;
            grid-row: 1;
            width: 32px;
          }

          .confirm {
            flex-direction: row;
            justify-content: space-between;
            padding: 6px 10px;
          }
        }

        /* Pulsanti */
        .actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;
        }

        .action {
          border: 1px solid var(--divider-color);
          border-radius: 10px;
          padding: 8px 14px;
          background: transparent;
          color: var(--primary-text-color);
          font-size: 14px;
          font-weight: 500;
        }

        .action.primary {
          background: var(--primary-color);
          color: var(--text-primary-color, #fff);
          border-color: var(--primary-color);
          font-weight: 600;
        }

        .action:disabled {
          opacity: .45;
          cursor: default;
        }

        /* Andamento 24 ore */
        .timeline {
          height: 32px;
          display: flex;
          overflow: hidden;
          border-radius: 8px;
          background: var(--divider-color);
          gap: 2px;
        }

        .timeline-segment {
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: 0;
          overflow: hidden;
        }

        .timeline-segment span {
          font-size: 11px;
          font-weight: 600;
          color: #fff;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
          text-shadow: 0 1px 2px rgba(0, 0, 0, .35);
        }

        .warm {
          background: #d9693f;
        }

        .cool {
          background: #4f86c6;
        }

        .timeline-hours {
          display: flex;
          justify-content: space-between;
          color: var(--secondary-text-color);
          font-size: 10px;
          margin-top: 4px;
          font-variant-numeric: tabular-nums;
        }

        .legend {
          display: flex;
          gap: 10px;
          font-size: 11px;
          color: var(--secondary-text-color);
        }

        .legend span {
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }

        .dot {
          width: 9px;
          height: 9px;
          border-radius: 3px;
          display: inline-block;
        }

        .empty-timeline {
          padding: 12px;
          background: var(--secondary-background-color);
          border-radius: 10px;
          color: var(--secondary-text-color);
          font-size: 13px;
          text-align: center;
          grid-column: 1 / -1;
        }

        /* Messaggi */
        .notice-slot:empty {
          display: none;
        }

        .notice {
          font-size: 13px;
          padding: 8px 12px;
          border-radius: 10px;
          overflow-wrap: anywhere;
        }

        .warning {
          background: var(--warning-color, #a66a00);
          color: #fff;
        }

        .error {
          background: var(--error-color);
          color: #fff;
        }

        .info {
          background: var(--secondary-background-color);
          color: var(--primary-text-color);
        }

        .meta {
          font-size: 10px;
          color: var(--secondary-text-color);
          overflow-wrap: anywhere;
          margin-top: -4px;
        }

        @media (max-width: 420px) {
          .actions .action {
            flex: 1;
          }
        }
      </style>

      <ha-card>
        <div class="wrap">
          <div class="header">
            <div class="header-icon">
              <ha-icon icon="mdi:calendar-clock"></ha-icon>
            </div>
            <div class="header-text">
              <div class="title">${this._escape(this._config.title)}</div>
              ${programs.length > 1 ? "" : `<div class="subtitle">${this._escape(activeProgram.name || activeProgram.entity)}</div>`}
            </div>
          </div>

          ${programs.length > 1 ? `<div class="tabs-box"><div class="tabs" data-many="${manyTabs}">${tabs}</div></div>` : ""}

          <div class="notice-slot" data-role="notice">${this._notice(draft, status)}</div>

          <div>
            <div class="section-head">
              <div class="section-title">Andamento delle 24 ore</div>
              <div class="legend">
                <span><i class="dot warm"></i>≥ 20 °C</span>
                <span><i class="dot cool"></i>&lt; 20 °C</span>
              </div>
            </div>
            <div data-role="timeline">${this._timeline(draft.slots)}</div>
          </div>

          <div>
            <div class="section-head">
              <div class="section-left">
                <div class="section-title">Fasce orarie</div>
                <div class="badge">${draft.slots.length} / ${maxSlots}</div>
              </div>

              <button
                class="chip"
                data-action="add"
                ${draft.slots.length >= maxSlots ? "disabled" : ""}>
                ＋ Aggiungi
              </button>
            </div>

            <div class="slots-box">
              <div class="slot-list">
                ${rows || `<div class="empty-timeline">Nessuna fascia configurata. Aggiungi la prima fascia oraria.</div>`}
              </div>
            </div>
          </div>

          <div class="actions">
            <button
              class="action"
              data-action="reload"
              ${this._busy ? "disabled" : ""}>
              Ricarica
            </button>

            <button
              class="action primary"
              data-action="save"
              ${!draft.dirty || this._busy || !!status ? "disabled" : ""}>
              ${this._busy ? "Salvataggio…" : "Salva programmazione"}
            </button>
          </div>

          <div class="meta">
            Entità: ${this._escape(activeProgram.entity)} · Limite fasce: ${maxSlots}
          </div>
        </div>
      </ha-card>
    `;

    this.shadowRoot.querySelectorAll("[data-action]").forEach((el) => {
      el.addEventListener("click", (ev) => this._onAction(ev.currentTarget));
    });

    this.shadowRoot.querySelectorAll("input[data-field]").forEach((el) => {
      el.addEventListener("change", (ev) => this._onFieldChange(ev.currentTarget));
    });
  }

  // Aggiorna solo le parti dinamiche (grafico, messaggi, pulsante Salva)
  // senza ricreare i campi: l'utente mantiene il focus mentre scrive.
  _refreshLive() {
    const program = this._config.programs[this._active];
    const draft = this._draft();
    const status = this._status(program);
    const root = this.shadowRoot;

    const timeline = root.querySelector('[data-role="timeline"]');
    if (timeline) timeline.innerHTML = this._timeline(draft.slots);

    const notice = root.querySelector('[data-role="notice"]');
    if (notice) notice.innerHTML = this._notice(draft, status);

    const save = root.querySelector('[data-action="save"]');
    if (save) save.disabled = !draft.dirty || this._busy || !!status;
  }

  _onFieldChange(input) {
    const draft = this._draft();
    const index = Number(input.dataset.index);
    const field = input.dataset.field;

    if (!draft.slots[index]) return;

    if (field === "time") {
      draft.slots[index].time = input.value;
    }

    if (field === "temp") {
      draft.slots[index].temp = input.value === "" ? "" : Number(input.value);

      const row = input.closest(".slot-row");
      if (row) row.dataset.tone = this._tone(draft.slots[index].temp);
    }

    draft.dirty = true;
    draft.error = "";
    this._message = "";

    this._refreshLive();
  }

  _onAction(button) {
    const action = button.dataset.action;
    const draft = this._draft();
    const program = this._config.programs[this._active];

    if (action === "program") {
      this._active = Number(button.dataset.index);
      this._pendingRemove = null;
      this._message = "";
      this._render();
      return;
    }

    if (action === "add") {
      const maxSlots = this._maxSlots(program);

      if (draft.slots.length >= maxSlots) return;

      let next = "00:00";

      if (draft.slots.length) {
        const validSlots = draft.slots.filter((s) => /^\d{1,2}:\d{2}$/.test(String(s.time)));

        if (validSlots.length) {
          const last = [...validSlots].sort(
            (a, b) => this._minutes(a.time) - this._minutes(b.time)
          ).at(-1);

          next = this._formatMinutes((this._minutes(last.time) + 60) % 1440);
        }
      }

      this._pendingRemove = null;

      draft.slots.push({
        time: next,
        temp: Number(program.default_temp ?? this._config.default_temp ?? 20),
      });

      draft.dirty = true;
      draft.error = "";
      this._message = "";

      this._render();
      return;
    }

    // Il cestino chiede prima conferma: l'eliminazione avviene solo con "Elimina".
    if (action === "remove") {
      this._pendingRemove = {
        key: program.entity,
        index: Number(button.dataset.index),
      };

      this._render();
      this.shadowRoot.querySelector('[data-action="remove-cancel"]')?.focus();
      return;
    }

    if (action === "remove-cancel") {
      this._pendingRemove = null;
      this._render();
      return;
    }

    if (action === "remove-confirm") {
      this._pendingRemove = null;
      draft.slots.splice(Number(button.dataset.index), 1);
      draft.dirty = true;
      draft.error = "";
      this._message = "";

      this._render();
      return;
    }

    if (action === "reload") {
      this._pendingRemove = null;
      this._reload(program);
      return;
    }

    if (action === "save") {
      this._pendingRemove = null;
      this._save(program, draft);
    }
  }

  // Ricarica gli stati aggiornati direttamente da Home Assistant.
  async _reload(program) {
    this._busy = true;
    this._message = "";
    this._render();

    try {
      const states = await this._hass.callWS({
        type: "get_states",
      });

      const entity = states.find(
        (item) => item.entity_id === program.entity
      );

      if (!entity) {
        throw new Error(`Entità non trovata: ${program.entity}`);
      }

      const raw = String(entity.state ?? "").trim();

      this._drafts[program.entity] = {
        slots: this._parse(raw),
        dirty: false,
        raw,
        externalChange: false,
        error: "",
      };

      this._lastRaw[program.entity] = raw;

      this._message = "Programmazione ricaricata dall'entità.";
      this._messageType = "info";

    } catch (err) {
      this._message = `Errore durante la ricarica: ${err?.message || err}`;
      this._messageType = "error";

    } finally {
      this._busy = false;
      this._render();
    }
  }

  async _save(program, draft) {
    const minTemp = Number(program.min_temp ?? this._config.min_temp);
    const maxTemp = Number(program.max_temp ?? this._config.max_temp);
    const step = Number(program.step ?? this._config.step);
    const maxSlots = this._maxSlots(program);
    const format = this._format(program);

    if (draft.slots.length > maxSlots) {
      return this._setError(`Hai superato il limite di ${maxSlots} fasce.`);
    }

    if ((format === "trvzb" || format === "tpwgzba") && draft.slots.length > 0) {
      if (!draft.slots.some(slot => slot.time === "00:00")) {
        return this._setError("La prima fascia deve iniziare alle 00:00.");
      }
    }

    // Gli orari duplicati sono consentiti: si controlla solo la validità
    // di ogni singola fascia.
    for (const slot of draft.slots) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)) {
        return this._setError(`Orario non valido: ${slot.time || "vuoto"}.`);
      }

      const temp = Number(slot.temp);

      if (slot.temp === "" || !Number.isFinite(temp) || temp < minTemp || temp > maxTemp) {
        return this._setError(
          `Temperatura non valida: ${slot.temp === "" ? "vuota" : slot.temp + " °C"}. Intervallo consentito: ${minTemp}–${maxTemp} °C.`
        );
      }

      if (
        !Number.isFinite(step) ||
        step <= 0 ||
        Math.abs((temp - minTemp) / step - Math.round((temp - minTemp) / step)) > 0.000001
      ) {
        return this._setError(
          `La temperatura ${slot.temp} °C non rispetta il passo di ${step} °C.`
        );
      }
    }

    const sorted = [...draft.slots].sort(
      (a, b) => this._minutes(a.time) - this._minutes(b.time)
    );

    const value = sorted.map((s) =>
      `${s.time}/${this._serializeTemperature(s.temp, program)}`
    ).join(" ");

    const service = program.service ||
      (program.entity.startsWith("text.")
        ? "text.set_value"
        : "input_text.set_value");

    const [domain, serviceName] = service.split(".");

    if (!domain || !serviceName) {
      return this._setError("Servizio non valido. Usa ad esempio text.set_value.");
    }

    this._busy = true;
    this._render();

    try {
      await this._hass.callService(domain, serviceName, {
        entity_id: program.entity,
        value,
      });

      draft.slots = sorted;
      draft.dirty = false;
      draft.raw = value;
      draft.externalChange = false;
      draft.error = "";

      this._lastRaw[program.entity] = value;

      this._message = "Programmazione salvata correttamente.";
      this._messageType = "info";

    } catch (err) {
      draft.error = `Errore durante il salvataggio: ${err?.message || err}`;

    } finally {
      this._busy = false;
      this._render();
    }
  }

  _setError(message) {
    const draft = this._draft();
    draft.error = message;
    this._render();
  }

  static getStubConfig() {
    return {
      title: "Programmazione riscaldamento",
      programs: [
        {
          name: "Lavorativi",
          entity: "text.termostato_schedule_weekday",
          format: "celsius",
        },
      ],
    };
  }
}

customElements.define("thermostat-schedule-editor", ThermostatScheduleEditor);

console.log(`🚀 Thermostat Schedule Editor ${THERMOSTAT_SCHEDULE_EDITOR_VERSION}: Modulo caricato correttamente!`);

window.customCards = window.customCards || [];

window.customCards.push({
  type: "thermostat-schedule-editor",
  name: "Thermostat Schedule Editor",
  description: "Editor grafico per programmazioni termostati, Sonoff TRVZB e TP-WGZBA.",
});
