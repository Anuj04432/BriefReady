/* BriefReady — Phase 2 Workbench Interactivity & Quote Highlighting */

(function () {
  "use strict";

  const state = {
    analysis: null,
    activeTab: "audit",
    sourceMode: "edit",
    focusedItemId: null,
  };

  const els = {
    rawInput: document.getElementById("raw-input"),
    sourcePreview: document.getElementById("source-preview"),
    modeEditBtn: document.getElementById("mode-edit-btn"),
    modeQuoteBtn: document.getElementById("mode-quote-btn"),
    analyzeBtn: document.getElementById("analyze-btn"),
    clearBtn: document.getElementById("clear-btn"),
    errorBanner: document.getElementById("error-banner"),
    emptyState: document.getElementById("empty-state"),
    panelAudit: document.getElementById("panel-audit"),
    panelBrief: document.getElementById("panel-brief"),
    panelQuestions: document.getElementById("panel-questions"),
    countAudit: document.getElementById("count-audit"),
    countChecklist: document.getElementById("count-checklist"),
    countQuestions: document.getElementById("count-questions"),
    tabButtons: Array.from(document.querySelectorAll(".tab-btn")),
    sampleChips: Array.from(document.querySelectorAll(".sample-chip")),
  };

  const ICONS = {
    ok: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    warn: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    miss: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
  };

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showError(message) {
    els.errorBanner.textContent = message;
    els.errorBanner.classList.remove("hidden");
  }

  function clearError() {
    els.errorBanner.textContent = "";
    els.errorBanner.classList.add("hidden");
  }

  function setSourceMode(mode) {
    state.sourceMode = mode;
    const isQuote = mode === "quote" && state.analysis !== null;
    els.modeEditBtn.classList.toggle("is-active", !isQuote);
    els.modeQuoteBtn.classList.toggle("is-active", isQuote);
    els.rawInput.classList.toggle("hidden", isQuote);
    els.sourcePreview.classList.toggle("hidden", !isQuote);
  }

  function setActiveTab(tabName) {
    state.activeTab = tabName;
    els.tabButtons.forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    if (!state.analysis) {
      els.emptyState.classList.remove("hidden");
      els.panelAudit.classList.add("hidden");
      els.panelBrief.classList.add("hidden");
      els.panelQuestions.classList.add("hidden");
      return;
    }

    els.emptyState.classList.add("hidden");
    els.panelAudit.classList.toggle("hidden", tabName !== "audit");
    els.panelBrief.classList.toggle("hidden", tabName !== "brief");
    els.panelQuestions.classList.toggle("hidden", tabName !== "questions");
  }

  function renderSourcePreview() {
    if (!state.analysis) {
      els.sourcePreview.textContent = "";
      return;
    }

    const raw = state.analysis.original_text;
    const candidates = [...state.analysis.confirmed, ...state.analysis.unclear]
      .filter((item) => Number.isInteger(item.start_idx) && Number.isInteger(item.end_idx));

    // Give priority to the currently focused quote so overlapping spans never block it
    candidates.sort((a, b) => {
      if (a.id === state.focusedItemId) return -1;
      if (b.id === state.focusedItemId) return 1;
      return a.start_idx - b.start_idx;
    });

    const chosen = [];
    for (const item of candidates) {
      const overlaps = chosen.some(
        (c) => item.start_idx < c.end_idx && item.end_idx > c.start_idx
      );
      if (!overlaps) {
        chosen.push(item);
      }
    }
    chosen.sort((a, b) => a.start_idx - b.start_idx);

    const frag = document.createDocumentFragment();
    let cursor = 0;

    for (const item of chosen) {
      if (item.start_idx > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, item.start_idx)));
      }
      const mark = document.createElement("mark");
      mark.className = `quote-span quote-span--${item.status}`;
      if (item.id === state.focusedItemId) {
        mark.classList.add("is-focused");
      }
      mark.dataset.itemId = item.id;
      mark.textContent = raw.slice(item.start_idx, item.end_idx);
      frag.appendChild(mark);
      cursor = item.end_idx;
    }

    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)));
    }

    els.sourcePreview.innerHTML = "";
    els.sourcePreview.appendChild(frag);

    if (state.focusedItemId) {
      const target = els.sourcePreview.querySelector(`mark[data-item-id="${CSS.escape(state.focusedItemId)}"]`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }

  function focusQuote(itemId) {
    state.focusedItemId = itemId;
    setSourceMode("quote");
    renderSourcePreview();
  }

  function renderEvidenceCard(item) {
    const hasSpan = Number.isInteger(item.start_idx) && Number.isInteger(item.end_idx);
    const clickableCls = hasSpan ? "evidence-card--clickable" : "";
    const quoteHtml = item.quote
      ? `<div class="quote-row">
           <code class="quote-chip">&ldquo;${escapeHtml(item.quote)}&rdquo;</code>
           ${hasSpan ? `<button type="button" class="locate-link" data-locate-id="${escapeHtml(item.id)}">Locate quote</button>` : ""}
         </div>`
      : "";
    const riskHtml = item.risk_note
      ? `<p class="risk-note"><strong>Why it matters:</strong> ${escapeHtml(item.risk_note)}</p>`
      : "";

    return `
      <article class="evidence-card evidence-card--${escapeHtml(item.status)} ${clickableCls}" ${hasSpan ? `data-card-locate="${escapeHtml(item.id)}"` : ""}>
        <div class="evidence-top">
          <h4 class="evidence-title">${escapeHtml(item.title)}</h4>
          <span class="pillar-tag">${escapeHtml(item.pillar)}</span>
        </div>
        <p class="evidence-detail">${escapeHtml(item.detail)}</p>
        ${quoteHtml}
        ${riskHtml}
      </article>
    `;
  }

  function renderAuditPanel(data) {
    const totalAudit = data.confirmed.length + data.unclear.length + data.missing.length;
    els.countAudit.textContent = String(totalAudit);

    const engineLabel = data.engine_mode === "hybrid_verified"
      ? "Hybrid + Quote Guardrail"
      : "Deterministic Rules + Quote Guardrail";

    const confirmedHtml = data.confirmed.length
      ? data.confirmed.map(renderEvidenceCard).join("")
      : '<p class="evidence-detail">No explicit confirmed requirements found yet.</p>';

    const unclearHtml = data.unclear.length
      ? data.unclear.map(renderEvidenceCard).join("")
      : '<p class="evidence-detail">No vague wording flagged in this message.</p>';

    const missingHtml = data.missing.length
      ? data.missing.map(renderEvidenceCard).join("")
      : '<p class="evidence-detail">All 6 core scoping pillars are covered.</p>';

    els.panelAudit.innerHTML = `
      <div class="readiness-strip">
        <div class="readiness-top">
          <span class="readiness-heading">Brief Readiness: ${data.readiness_score}/100 &mdash; ${escapeHtml(data.readiness_label)}</span>
          <span class="engine-badge">${escapeHtml(engineLabel)}</span>
        </div>
        <div class="meter-track" role="progressbar" aria-valuenow="${data.readiness_score}" aria-valuemin="0" aria-valuemax="100">
          <div class="meter-fill" style="width: ${data.readiness_score}%"></div>
        </div>
        <div class="count-pills">
          <span class="status-pill status-pill--ok">${ICONS.ok} ${data.confirmed.length} Confirmed</span>
          <span class="status-pill status-pill--warn">${ICONS.warn} ${data.unclear.length} Unclear</span>
          <span class="status-pill status-pill--miss">${ICONS.miss} ${data.missing.length} Missing</span>
        </div>
      </div>

      <div class="audit-section">
        <h3 class="section-heading">${ICONS.ok} Confirmed Requirements (Exact Quotes Cited)</h3>
        <div class="evidence-list">${confirmedHtml}</div>
      </div>

      <div class="audit-section">
        <h3 class="section-heading">${ICONS.warn} Unclear Wording (Needs Clarification)</h3>
        <div class="evidence-list">${unclearHtml}</div>
      </div>

      <div class="audit-section">
        <h3 class="section-heading">${ICONS.miss} Missing Decisions (Unsettled)</h3>
        <div class="evidence-list">${missingHtml}</div>
      </div>
    `;

    els.panelAudit.querySelectorAll("[data-locate-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        focusQuote(btn.dataset.locateId);
      });
    });

    els.panelAudit.querySelectorAll("[data-card-locate]").forEach((card) => {
      card.addEventListener("click", () => {
        focusQuote(card.dataset.cardLocate);
      });
    });
  }

  function renderBriefValue(val) {
    if (val === "To be confirmed") {
      return '<span class="tbc-badge">To be confirmed</span>';
    }
    return escapeHtml(val);
  }

  function renderBriefPanel(data) {
    els.countChecklist.textContent = String(data.checklist.length);
    const b = data.brief;

    const fields = [
      ["Project Overview", b.project_overview],
      ["Pages & Structure", b.pages_and_structure],
      ["Core Features", b.core_features],
      ["Timeline & Deadline", b.timeline_and_deadline],
      ["Content & Assets Owner", b.content_and_assets_owner],
      ["Constraints & Budget", b.constraints_and_budget],
      ["Definition of Done", b.definition_of_done],
    ];

    const fieldsHtml = fields
      .map(
        ([label, val]) => `
        <div class="brief-field">
          <div class="brief-field-label">${escapeHtml(label)}</div>
          <div class="brief-field-value">${renderBriefValue(val)}</div>
        </div>`
      )
      .join("");

    const checklistHtml = data.checklist
      .map((item) => {
        const badge =
          item.status === "Confirmed"
            ? `<span class="status-pill status-pill--ok">Confirmed</span>`
            : `<span class="tbc-badge">To be confirmed</span>`;
        return `
          <li class="checklist-row">
            <span>${escapeHtml(item.label)}</span>
            ${badge}
          </li>
        `;
      })
      .join("");

    els.panelBrief.innerHTML = `
      <h3 class="brief-doc-title">Draft Project Brief (Confirmed Facts Only)</h3>
      <div class="brief-grid">${fieldsHtml}</div>

      <h3 class="section-heading">Deliverables &amp; Scope Checklist</h3>
      <ul class="checklist-items">${checklistHtml}</ul>

      <div class="phase-note">
        Phase 2 preview: inline editing, human overrides, local auto-save, and 1-click Copy will be unlocked in Phase 3.
      </div>
    `;
  }

  function renderQuestionsPanel(data) {
    els.countQuestions.textContent = String(data.questions.length);

    if (!data.questions.length) {
      els.panelQuestions.innerHTML = `
        <p class="evidence-detail">No open clarification questions are needed—all core pillars appear confirmed.</p>
      `;
      return;
    }

    const cardsHtml = data.questions
      .map((q, idx) => {
        const tierLabel = q.tier === "blocker" ? "Ask First — Blocker" : "Good to Clarify";
        const optionsHtml = q.options.length
          ? `<div class="question-options">
               ${q.options.map((opt) => `<span class="option-chip">${escapeHtml(opt)}</span>`).join("")}
             </div>`
          : "";
        return `
          <article class="question-card">
            <span class="question-tier question-tier--${escapeHtml(q.tier)}">${tierLabel} &middot; ${escapeHtml(q.pillar)}</span>
            <p class="question-text">${idx + 1}. ${escapeHtml(q.question)}</p>
            ${optionsHtml}
          </article>
        `;
      })
      .join("");

    els.panelQuestions.innerHTML = `
      <h3 class="brief-doc-title">Prioritized Questions for the Client</h3>
      ${cardsHtml}
      <div class="phase-note">
        Phase 2 preview: inline question customization and 1-click Email / WhatsApp / Markdown copy arrive in Phase 3.
      </div>
    `;
  }

  async function runAnalysis() {
    clearError();
    const rawText = els.rawInput.value;
    if (!rawText.trim()) {
      showError("Please paste a client project request or click one of the sample buttons above.");
      els.rawInput.focus();
      return;
    }

    els.analyzeBtn.disabled = true;
    const labelSpan = els.analyzeBtn.querySelector("span");
    if (labelSpan) labelSpan.textContent = "Reviewing...";

    try {
      const resp = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: rawText, use_llm: true }),
      });

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.detail || `Request failed (${resp.status})`);
      }

      const data = await resp.json();
      state.analysis = data;
      state.focusedItemId = null;

      els.modeQuoteBtn.disabled = false;
      setSourceMode("quote");
      renderSourcePreview();

      renderAuditPanel(data);
      renderBriefPanel(data);
      renderQuestionsPanel(data);
      setActiveTab(state.activeTab);
    } catch (err) {
      showError(err.message || "Could not analyze the project request.");
    } finally {
      els.analyzeBtn.disabled = false;
      if (labelSpan) labelSpan.textContent = "Review Request";
    }
  }

  function resetAll() {
    clearError();
    state.analysis = null;
    state.focusedItemId = null;
    els.rawInput.value = "";
    els.modeQuoteBtn.disabled = true;
    els.countAudit.textContent = "0";
    els.countChecklist.textContent = "0";
    els.countQuestions.textContent = "0";
    els.sampleChips.forEach((c) => c.classList.remove("is-active"));
    setSourceMode("edit");
    setActiveTab("audit");
    els.rawInput.focus();
  }

  // Event wiring
  els.analyzeBtn.addEventListener("click", runAnalysis);
  els.clearBtn.addEventListener("click", resetAll);

  els.modeEditBtn.addEventListener("click", () => setSourceMode("edit"));
  els.modeQuoteBtn.addEventListener("click", () => {
    if (state.analysis) setSourceMode("quote");
  });

  els.rawInput.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runAnalysis();
    }
  });

  els.tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
  });

  els.sampleChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      els.sampleChips.forEach((c) => c.classList.remove("is-active"));
      chip.classList.add("is-active");
      els.rawInput.value = chip.dataset.sampleText || "";
      runAnalysis();
    });
  });
})();
