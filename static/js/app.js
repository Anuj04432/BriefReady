/* BriefReady — Phase 3 Workbench: Audit Overrides, Inline Editing, Persistence & Copy Export */

(function () {
  "use strict";

  const STORAGE_KEY = "briefready_draft_v1";

  const PILLAR_TO_BRIEF_KEY = {
    "Pages & Scope": "pages_and_structure",
    "Core Features": "core_features",
    "Timeline & Deadline": "timeline_and_deadline",
    "Content & Assets Owner": "content_and_assets_owner",
    "Constraints & Budget": "constraints_and_budget",
    "Definition of Done": "definition_of_done",
  };

  const BRIEF_FIELDS = [
    ["project_overview", "Project Overview"],
    ["pages_and_structure", "Pages & Structure"],
    ["core_features", "Core Features"],
    ["timeline_and_deadline", "Timeline & Deadline"],
    ["content_and_assets_owner", "Content & Assets Owner"],
    ["constraints_and_budget", "Constraints & Budget"],
    ["definition_of_done", "Definition of Done"],
  ];

  const CORE_PILLARS = Object.keys(PILLAR_TO_BRIEF_KEY);

  const state = {
    analysis: null,
    userConfirmed: [],
    resolvedSourceIds: [],
    dismissedMissingIds: [],
    briefDraft: null,
    checklist: [],
    questions: [],
    includeOptionsInCopy: true,
    activeTab: "audit",
    sourceMode: "edit",
    focusedItemId: null,
    openOverrideId: null,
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
    saveIndicator: document.getElementById("save-indicator"),
    toastBanner: document.getElementById("toast-banner"),
    charCounter: document.getElementById("char-counter"),
    wordCounter: document.getElementById("word-counter"),
    useLlmToggle: document.getElementById("use-llm-toggle"),
    tabButtons: Array.from(document.querySelectorAll(".tab-btn")),
    sampleChips: Array.from(document.querySelectorAll(".sample-chip")),
  };

  const ICONS = {
    ok: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    warn: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    miss: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
  };

  let toastTimer = null;

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    if (!els.toastBanner) return;
    els.toastBanner.textContent = message;
    els.toastBanner.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toastBanner.classList.add("hidden");
    }, 2200);
  }

  function showError(message) {
    els.errorBanner.textContent = message;
    els.errorBanner.classList.remove("hidden");
  }

  function clearError() {
    els.errorBanner.textContent = "";
    els.errorBanner.classList.add("hidden");
  }

  function updateInputMeta() {
    const val = els.rawInput.value;
    const chars = val.length;
    const words = val.trim() ? val.trim().split(/\s+/).length : 0;
    if (els.charCounter) els.charCounter.textContent = `${chars.toLocaleString()} / 15,000 chars`;
    if (els.wordCounter) els.wordCounter.textContent = `${words} ${words === 1 ? "word" : "words"}`;
  }

  function downloadTextFile(filename, content) {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${filename}`);
  }

  function persistState() {
    if (!state.analysis) {
      localStorage.removeItem(STORAGE_KEY);
      if (els.saveIndicator) els.saveIndicator.classList.add("hidden");
      return;
    }
    try {
      const payload = {
        rawText: els.rawInput.value,
        analysis: state.analysis,
        userConfirmed: state.userConfirmed,
        resolvedSourceIds: state.resolvedSourceIds,
        dismissedMissingIds: state.dismissedMissingIds,
        briefDraft: state.briefDraft,
        checklist: state.checklist,
        questions: state.questions,
        includeOptionsInCopy: state.includeOptionsInCopy,
        activeTab: state.activeTab,
        sourceMode: state.sourceMode,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      if (els.saveIndicator) els.saveIndicator.classList.remove("hidden");
    } catch (_err) {
      // Ignore storage quota errors silently
    }
  }

  function setSourceMode(mode) {
    state.sourceMode = mode;
    const isQuote = mode === "quote" && state.analysis !== null;
    els.modeEditBtn.classList.toggle("is-active", !isQuote);
    els.modeQuoteBtn.classList.toggle("is-active", isQuote);
    els.rawInput.classList.toggle("hidden", isQuote);
    els.sourcePreview.classList.toggle("hidden", !isQuote);
    if (state.analysis) persistState();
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
    persistState();
  }

  function isFieldResolved(value) {
    const clean = (value || "").trim();
    return Boolean(clean) && clean.toLowerCase() !== "to be confirmed";
  }

  function computeLiveView() {
    const a = state.analysis;
    const resolvedSet = new Set(state.resolvedSourceIds);
    const dismissedSet = new Set(state.dismissedMissingIds);

    const confirmed = [...a.confirmed, ...state.userConfirmed];
    const unclear = a.unclear.filter((u) => !resolvedSet.has(u.id));
    const missing = a.missing.filter((m) => {
      if (resolvedSet.has(m.id) || dismissedSet.has(m.id)) return false;
      const briefKey = PILLAR_TO_BRIEF_KEY[m.pillar];
      if (briefKey && state.briefDraft && isFieldResolved(state.briefDraft[briefKey])) {
        return false;
      }
      return true;
    });

    const coveredPillars = new Set(confirmed.map((c) => c.pillar));
    if (state.briefDraft) {
      for (const pillar of CORE_PILLARS) {
        const key = PILLAR_TO_BRIEF_KEY[pillar];
        if (isFieldResolved(state.briefDraft[key])) {
          coveredPillars.add(pillar);
        }
      }
    }

    const coveredCore = CORE_PILLARS.filter((p) => coveredPillars.has(p)).length;
    let score = Math.round((coveredCore / CORE_PILLARS.length) * 85);
    if (coveredPillars.has("Deliverable & Overview") || isFieldResolved(state.briefDraft?.project_overview)) {
      score += 15;
    }
    score = Math.max(0, Math.min(100, score - Math.min(unclear.length * 6, 30)));

    let label = "Low Readiness — High Scope Risk";
    if (score >= 75) label = "Strong Brief — Ready to Confirm";
    else if (score >= 40) label = "Partially Defined — Clarify Before Quoting";

    return {
      confirmed,
      unclear,
      missing,
      dismissedCount: a.missing.filter((m) => dismissedSet.has(m.id)).length,
      score,
      label,
    };
  }

  function renderSourcePreview() {
    if (!state.analysis) {
      els.sourcePreview.textContent = "";
      return;
    }

    const raw = state.analysis.original_text;
    const candidates = [...state.analysis.confirmed, ...state.analysis.unclear].filter(
      (item) => Number.isInteger(item.start_idx) && Number.isInteger(item.end_idx)
    );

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
      if (!overlaps) chosen.push(item);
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
      const target = els.sourcePreview.querySelector(
        `mark[data-item-id="${CSS.escape(state.focusedItemId)}"]`
      );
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

  function promoteGapToConfirmed(itemId, confirmedAnswer) {
    const clean = confirmedAnswer.trim();
    if (!clean) return;

    const sourceItem =
      state.analysis.unclear.find((u) => u.id === itemId) ||
      state.analysis.missing.find((m) => m.id === itemId);
    if (!sourceItem) return;

    if (!state.resolvedSourceIds.includes(itemId)) {
      state.resolvedSourceIds.push(itemId);
    }

    state.userConfirmed.push({
      id: `manual-${Date.now()}`,
      pillar: sourceItem.pillar,
      title: `${sourceItem.pillar} confirmed`,
      detail: clean,
      status: "confirmed",
      quote: null,
      manualSource: "Confirmed by user (manual clarification)",
    });

    const briefKey = PILLAR_TO_BRIEF_KEY[sourceItem.pillar];
    if (briefKey && state.briefDraft) {
      const currentVal = (state.briefDraft[briefKey] || "").trim();
      state.briefDraft[briefKey] =
        !currentVal || currentVal.toLowerCase() === "to be confirmed"
          ? clean
          : `${currentVal} | ${clean}`;
    }

    // Update matching checklist item or append if none
    const matchingChk = state.checklist.find(
      (c) =>
        c.status === "To be confirmed" &&
        c.label.toLowerCase().includes(sourceItem.pillar.split(" ")[0].toLowerCase())
    );
    if (matchingChk) {
      matchingChk.label = `${sourceItem.pillar}: ${clean}`;
      matchingChk.status = "Confirmed";
    } else {
      state.checklist.push({
        id: `chk-u-${Date.now()}`,
        label: `${sourceItem.pillar}: ${clean}`,
        status: "Confirmed",
        done: false,
      });
    }

    // Untoggle linked question so it isn't sent to client unnecessarily
    state.questions.forEach((q) => {
      if (q.linked_item_id === itemId) q.include = false;
    });

    state.openOverrideId = null;
    persistState();
    renderAllPanels();
    showToast(`Confirmed "${sourceItem.pillar}" and updated Draft Brief.`);
  }

  function dismissMissingItem(itemId) {
    if (!state.dismissedMissingIds.includes(itemId)) {
      state.dismissedMissingIds.push(itemId);
    }
    state.questions.forEach((q) => {
      if (q.linked_item_id === itemId) q.include = false;
    });
    state.openOverrideId = null;
    persistState();
    renderAllPanels();
    showToast("Missing item dismissed.");
  }

  function restoreDismissedItems() {
    state.dismissedMissingIds = [];
    persistState();
    renderAllPanels();
    showToast("Dismissed items restored.");
  }

  function renderEvidenceCard(item) {
    const hasSpan = Number.isInteger(item.start_idx) && Number.isInteger(item.end_idx);
    const clickableCls = hasSpan ? "evidence-card--clickable" : "";
    const isDrawerOpen = state.openOverrideId === item.id;

    let quoteHtml = "";
    if (item.quote) {
      quoteHtml = `
        <div class="quote-row">
          <code class="quote-chip">&ldquo;${escapeHtml(item.quote)}&rdquo;</code>
          ${hasSpan ? `<button type="button" class="locate-link" data-locate-id="${escapeHtml(item.id)}">Locate quote</button>` : ""}
        </div>`;
    } else if (item.manualSource) {
      quoteHtml = `
        <div class="quote-row">
          <span class="engine-badge">${escapeHtml(item.manualSource)}</span>
        </div>`;
    }

    const riskHtml = item.risk_note
      ? `<p class="risk-note"><strong>Why it matters:</strong> ${escapeHtml(item.risk_note)}</p>`
      : "";

    let actionsHtml = "";
    if (item.status === "unclear" || item.status === "missing") {
      const chips = (item.question_options || [])
        .map(
          (opt) =>
            `<button type="button" class="override-chip" data-pick-option="${escapeHtml(opt)}" data-target-id="${escapeHtml(item.id)}">${escapeHtml(opt)}</button>`
        )
        .join("");

      actionsHtml = `
        <div class="card-actions">
          <button type="button" class="btn-xs btn-xs--accent" data-toggle-override="${escapeHtml(item.id)}">
            ${isDrawerOpen ? "Cancel" : "Confirm / Resolve"}
          </button>
          ${item.status === "missing" ? `<button type="button" class="btn-xs" data-dismiss-id="${escapeHtml(item.id)}">Dismiss</button>` : ""}
        </div>
        ${
          isDrawerOpen
            ? `<div class="override-drawer" data-drawer-for="${escapeHtml(item.id)}">
                 ${chips ? `<div class="override-chips">${chips}</div>` : ""}
                 <div class="override-row">
                   <input type="text" class="inline-input" placeholder="Type confirmed detail from call or chat..." data-override-input="${escapeHtml(item.id)}">
                   <button type="button" class="btn-xs btn-xs--accent" data-save-override="${escapeHtml(item.id)}">Save as Confirmed</button>
                 </div>
               </div>`
            : ""
        }
      `;
    }

    return `
      <article class="evidence-card evidence-card--${escapeHtml(item.status)} ${clickableCls}" ${hasSpan ? `data-card-locate="${escapeHtml(item.id)}"` : ""}>
        <div class="evidence-top">
          <h4 class="evidence-title">${escapeHtml(item.title)}</h4>
          <span class="pillar-tag">${escapeHtml(item.pillar)}</span>
        </div>
        <p class="evidence-detail">${escapeHtml(item.detail)}</p>
        ${quoteHtml}
        ${riskHtml}
        ${actionsHtml}
      </article>
    `;
  }

  function renderAuditPanel() {
    const view = computeLiveView();
    els.countAudit.textContent = String(
      view.confirmed.length + view.unclear.length + view.missing.length
    );

    const engineLabel =
      state.analysis.engine_mode === "hybrid_verified"
        ? "Hybrid + Quote Guardrail"
        : "Deterministic Rules + Quote Guardrail";

    const confirmedHtml = view.confirmed.length
      ? view.confirmed.map(renderEvidenceCard).join("")
      : '<p class="evidence-detail">No explicit confirmed requirements yet.</p>';

    const unclearHtml = view.unclear.length
      ? view.unclear.map(renderEvidenceCard).join("")
      : '<p class="evidence-detail">No unresolved vague wording remaining.</p>';

    const missingHtml = view.missing.length
      ? view.missing.map(renderEvidenceCard).join("")
      : '<p class="evidence-detail">All 6 core scoping pillars are covered or resolved.</p>';

    const dismissedBar =
      view.dismissedCount > 0
        ? `<div class="dismissed-bar">
             <span>${view.dismissedCount} missing decision(s) dismissed.</span>
             <button type="button" id="restore-dismissed-btn" class="btn-xs">Restore dismissed</button>
           </div>`
        : "";

    els.panelAudit.innerHTML = `
      <div class="readiness-strip">
        <div class="readiness-top">
          <span class="readiness-heading">Brief Readiness: ${view.score}/100 &mdash; ${escapeHtml(view.label)}</span>
          <span class="engine-badge">${escapeHtml(engineLabel)}</span>
        </div>
        <div class="meter-track" role="progressbar" aria-valuenow="${view.score}" aria-valuemin="0" aria-valuemax="100">
          <div class="meter-fill" style="width: ${view.score}%"></div>
        </div>
        <div class="count-pills">
          <span class="status-pill status-pill--ok">${ICONS.ok} ${view.confirmed.length} Confirmed</span>
          <span class="status-pill status-pill--warn">${ICONS.warn} ${view.unclear.length} Unclear</span>
          <span class="status-pill status-pill--miss">${ICONS.miss} ${view.missing.length} Missing</span>
          ${state.analysis.rejected_unverified_count > 0 ? `<span class="guardrail-badge">Guardrail blocked ${state.analysis.rejected_unverified_count} unverified claim(s)</span>` : ""}
        </div>
        ${state.analysis.fallback_reason ? `<div class="fallback-banner">${escapeHtml(state.analysis.fallback_reason)}</div>` : ""}
      </div>

      <div class="audit-section">
        <h3 class="section-heading">${ICONS.ok} Confirmed Requirements</h3>
        <div class="evidence-list">${confirmedHtml}</div>
      </div>

      ${(state.analysis.exclusions && state.analysis.exclusions.length) ? `
      <div class="audit-section">
        <h3 class="section-heading">Excluded by Client (Out of Scope)</h3>
        <div class="evidence-list">
          ${state.analysis.exclusions.map((ex) => {
            const hasExSpan = Number.isInteger(ex.start_idx) && Number.isInteger(ex.end_idx);
            return `<article class="evidence-card evidence-card--excluded">
              <div class="evidence-top">
                <h4 class="evidence-title">${escapeHtml(ex.title)}</h4>
                <span class="pillar-tag">Out of Scope</span>
              </div>
              <p class="evidence-detail">${escapeHtml(ex.detail)}</p>
              ${ex.quote ? `<div class="quote-row"><code class="quote-chip">&ldquo;${escapeHtml(ex.quote)}&rdquo;</code>${hasExSpan ? `<button type="button" class="locate-link" data-locate-id="${escapeHtml(ex.id)}">Locate quote</button>` : ""}</div>` : ""}
            </article>`;
          }).join("")}
        </div>
      </div>` : ""}

      <div class="audit-section">
        <h3 class="section-heading">${ICONS.warn} Unclear Wording (Needs Clarification)</h3>
        <div class="evidence-list">${unclearHtml}</div>
      </div>

      <div class="audit-section">
        <h3 class="section-heading">${ICONS.miss} Missing Decisions (Unsettled)</h3>
        <div class="evidence-list">${missingHtml}</div>
        ${dismissedBar}
      </div>
    `;

    els.panelAudit.querySelectorAll("[data-locate-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        focusQuote(btn.dataset.locateId);
      });
    });

    els.panelAudit.querySelectorAll("[data-card-locate]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("button, input, .override-drawer")) return;
        focusQuote(card.dataset.cardLocate);
      });
    });

    els.panelAudit.querySelectorAll("[data-toggle-override]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.toggleOverride;
        state.openOverrideId = state.openOverrideId === id ? null : id;
        renderAuditPanel();
        if (state.openOverrideId) {
          const inp = els.panelAudit.querySelector(`[data-override-input="${CSS.escape(id)}"]`);
          if (inp) inp.focus();
        }
      });
    });

    els.panelAudit.querySelectorAll("[data-pick-option]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const id = chip.dataset.targetId;
        const inp = els.panelAudit.querySelector(`[data-override-input="${CSS.escape(id)}"]`);
        if (inp) {
          inp.value = chip.dataset.pickOption;
          inp.focus();
        }
      });
    });

    els.panelAudit.querySelectorAll("[data-save-override]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.saveOverride;
        const inp = els.panelAudit.querySelector(`[data-override-input="${CSS.escape(id)}"]`);
        if (inp && inp.value.trim()) {
          promoteGapToConfirmed(id, inp.value);
        }
      });
    });

    els.panelAudit.querySelectorAll("[data-override-input]").forEach((inp) => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const id = inp.dataset.overrideInput;
          if (inp.value.trim()) promoteGapToConfirmed(id, inp.value);
        }
      });
    });

    els.panelAudit.querySelectorAll("[data-dismiss-id]").forEach((btn) => {
      btn.addEventListener("click", () => dismissMissingItem(btn.dataset.dismissId));
    });

    const restoreBtn = document.getElementById("restore-dismissed-btn");
    if (restoreBtn) {
      restoreBtn.addEventListener("click", restoreDismissedItems);
    }
  }

  function formatBriefText(markdown) {
    const b = state.briefDraft;
    const lines = [];
    lines.push(markdown ? "# Project Brief (Draft)" : "PROJECT BRIEF (DRAFT)");
    lines.push("");

    for (const [key, label] of BRIEF_FIELDS) {
      const val = b[key] || "To be confirmed";
      lines.push(markdown ? `**${label}:** ${val}` : `${label}: ${val}`);
    }

    lines.push("");
    lines.push(markdown ? "## Deliverables Checklist" : "DELIVERABLES CHECKLIST");
    state.checklist.forEach((item) => {
      const box = item.done ? "[x]" : "[ ]";
      lines.push(`${markdown ? "- " : ""}${box} ${item.label} (${item.status})`);
    });

    return lines.join("\n");
  }

  function formatChecklistText() {
    const lines = ["DELIVERABLES CHECKLIST", ""];
    state.checklist.forEach((item) => {
      const box = item.done ? "[x]" : "[ ]";
      lines.push(`${box} ${item.label} — ${item.status}`);
    });
    return lines.join("\n");
  }

  function renderBriefPanel() {
    els.countChecklist.textContent = String(state.checklist.length);
    const b = state.briefDraft;

    const fieldsHtml = BRIEF_FIELDS.map(([key, label]) => {
      const val = b[key] || "To be confirmed";
      const resolved = isFieldResolved(val);
      const badgeHtml = resolved
        ? `<span class="status-pill status-pill--ok" data-badge-for="${key}">Confirmed</span>`
        : `<span class="tbc-badge" data-badge-for="${key}">To be confirmed</span>`;

      return `
        <div class="brief-field">
          <div class="brief-field-head">
            <label for="brief-${key}" class="brief-field-label">${escapeHtml(label)}</label>
            ${badgeHtml}
          </div>
          <textarea
            id="brief-${key}"
            class="inline-textarea brief-field-textarea ${resolved ? "" : "is-tbc"}"
            data-brief-key="${key}"
            rows="2"
          >${escapeHtml(val)}</textarea>
        </div>
      `;
    }).join("");

    const checklistHtml = state.checklist
      .map((item, idx) => {
        const isOk = item.status === "Confirmed";
        return `
          <li class="checklist-row checklist-row--editable" data-chk-id="${escapeHtml(item.id)}">
            <input type="checkbox" class="chk-toggle" ${item.done ? "checked" : ""} data-chk-done="${idx}" aria-label="Mark deliverable done">
            <input type="text" class="chk-input ${item.done ? "is-done" : ""}" value="${escapeHtml(item.label)}" data-chk-label="${idx}" aria-label="Deliverable description">
            <button type="button" class="status-toggle-btn ${isOk ? "status-toggle-btn--ok" : "status-toggle-btn--tbc"}" data-chk-status="${idx}" title="Click to toggle Confirmed / To be confirmed">
              ${escapeHtml(item.status)}
            </button>
            <button type="button" class="icon-delete-btn" data-chk-del="${idx}" aria-label="Remove deliverable">&times;</button>
          </li>
        `;
      })
      .join("");

    els.panelBrief.innerHTML = `
      <div class="action-toolbar">
        <h3 class="brief-doc-title" style="margin:0;">Editable Draft Brief &amp; Checklist</h3>
        <div class="btn-row">
          <button type="button" id="copy-brief-text" class="btn-secondary">${ICONS.copy} <span>Copy Brief</span></button>
          <button type="button" id="copy-brief-md" class="btn-secondary">${ICONS.copy} <span>Copy Markdown</span></button>
          <button type="button" id="copy-checklist-btn" class="btn-secondary">${ICONS.copy} <span>Copy Checklist</span></button>
          <button type="button" id="download-brief-md" class="btn-secondary"><span>Download .md</span></button>
        </div>
      </div>

      <div class="brief-grid">${fieldsHtml}</div>

      <h3 class="section-heading">Deliverables &amp; Scope Checklist</h3>
      <ul class="checklist-items">${checklistHtml}</ul>

      <form id="add-deliverable-form" class="add-row-form">
        <input type="text" id="new-deliverable-input" class="inline-input" placeholder="Add a deliverable or milestone..." aria-label="New deliverable">
        <select id="new-deliverable-status" class="inline-select" aria-label="Initial status">
          <option value="Confirmed">Confirmed</option>
          <option value="To be confirmed">To be confirmed</option>
        </select>
        <button type="submit" class="btn-secondary">+ Add Deliverable</button>
      </form>
    `;

    // Wire brief textareas without full re-render on input so cursor stays intact
    els.panelBrief.querySelectorAll("[data-brief-key]").forEach((ta) => {
      ta.addEventListener("input", () => {
        const key = ta.dataset.briefKey;
        state.briefDraft[key] = ta.value;
        const resolved = isFieldResolved(ta.value);
        ta.classList.toggle("is-tbc", !resolved);
        const badge = els.panelBrief.querySelector(`[data-badge-for="${key}"]`);
        if (badge) {
          badge.className = resolved ? "status-pill status-pill--ok" : "tbc-badge";
          badge.textContent = resolved ? "Confirmed" : "To be confirmed";
        }
        persistState();
      });

      ta.addEventListener("blur", () => {
        const key = ta.dataset.briefKey;
        if (!ta.value.trim()) {
          ta.value = "To be confirmed";
          state.briefDraft[key] = "To be confirmed";
          ta.classList.add("is-tbc");
          const badge = els.panelBrief.querySelector(`[data-badge-for="${key}"]`);
          if (badge) {
            badge.className = "tbc-badge";
            badge.textContent = "To be confirmed";
          }
          persistState();
        }
        renderAuditPanel();
      });
    });

    // Wire checklist interactions
    els.panelBrief.querySelectorAll("[data-chk-done]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const idx = Number(cb.dataset.chkDone);
        state.checklist[idx].done = cb.checked;
        const txt = els.panelBrief.querySelector(`[data-chk-label="${idx}"]`);
        if (txt) txt.classList.toggle("is-done", cb.checked);
        persistState();
      });
    });

    els.panelBrief.querySelectorAll("[data-chk-label]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.chkLabel);
        state.checklist[idx].label = inp.value;
        persistState();
      });
    });

    els.panelBrief.querySelectorAll("[data-chk-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.chkStatus);
        const nextStatus =
          state.checklist[idx].status === "Confirmed" ? "To be confirmed" : "Confirmed";
        state.checklist[idx].status = nextStatus;
        persistState();
        renderBriefPanel();
      });
    });

    els.panelBrief.querySelectorAll("[data-chk-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.chkDel);
        state.checklist.splice(idx, 1);
        persistState();
        renderBriefPanel();
      });
    });

    const addForm = document.getElementById("add-deliverable-form");
    addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("new-deliverable-input");
      const sel = document.getElementById("new-deliverable-status");
      const text = inp.value.trim();
      if (!text) return;
      state.checklist.push({
        id: `chk-custom-${Date.now()}`,
        label: text,
        status: sel.value,
        done: false,
      });
      persistState();
      renderBriefPanel();
    });

    document.getElementById("copy-brief-text").addEventListener("click", (e) => {
      copyToClipboard(formatBriefText(false), e.currentTarget, "Brief copied as plain text.");
    });
    document.getElementById("copy-brief-md").addEventListener("click", (e) => {
      copyToClipboard(formatBriefText(true), e.currentTarget, "Brief copied as Markdown.");
    });
    document.getElementById("copy-checklist-btn").addEventListener("click", (e) => {
      copyToClipboard(formatChecklistText(), e.currentTarget, "Deliverables checklist copied.");
    });
    document.getElementById("download-brief-md").addEventListener("click", () => {
      downloadTextFile("briefready-draft.md", formatBriefText(true));
    });
  }

  function formatQuestionsText(mode) {
    const selected = state.questions.filter((q) => q.include && q.question.trim());
    if (!selected.length) return "No questions selected.";

    const lines = [];
    if (mode === "email") {
      lines.push("Hi,");
      lines.push("");
      lines.push("Thanks for sharing the project request! Before I prepare an accurate timeline and quote, could you confirm a few quick details?");
      lines.push("");
    } else if (mode === "markdown") {
      lines.push("## Clarification Questions");
      lines.push("");
    }

    selected.forEach((q, idx) => {
      const prefix = q.tier === "blocker" ? "[Priority] " : "";
      lines.push(`${idx + 1}. ${prefix}${q.question.trim()}`);
      if (state.includeOptionsInCopy && q.options && q.options.length) {
        lines.push(`   Options: ${q.options.join(" / ")}`);
      }
    });

    if (mode === "email") {
      lines.push("");
      lines.push("Once these are confirmed, I'll finalize the brief and kickoff plan.");
    }

    return lines.join("\n");
  }

  function renderQuestionsPanel() {
    const includedCount = state.questions.filter((q) => q.include).length;
    els.countQuestions.textContent = String(includedCount);

    const cardsHtml = state.questions.length
      ? state.questions
          .map((q, idx) => {
            const tierLabel = q.tier === "blocker" ? "Ask First — Blocker" : "Good to Clarify";
            const optionsHtml =
              q.options && q.options.length
                ? `<div class="question-options">
                     ${q.options.map((opt) => `<span class="option-chip">${escapeHtml(opt)}</span>`).join("")}
                   </div>`
                : "";
            return `
              <article class="question-card">
                <div class="question-head">
                  <div>
                    <span class="question-tier question-tier--${escapeHtml(q.tier)}">${tierLabel} &middot; ${escapeHtml(q.pillar)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <label class="question-include">
                      <input type="checkbox" ${q.include ? "checked" : ""} data-q-include="${idx}">
                      <span>Include</span>
                    </label>
                    <button type="button" class="icon-delete-btn" data-q-del="${idx}" aria-label="Remove question">&times;</button>
                  </div>
                </div>
                <textarea class="inline-textarea question-textarea" data-q-text="${idx}" aria-label="Edit client question">${escapeHtml(q.question)}</textarea>
                ${optionsHtml}
              </article>
            `;
          })
          .join("")
      : '<p class="evidence-detail">No open clarification questions remaining.</p>';

    els.panelQuestions.innerHTML = `
      <div class="action-toolbar">
        <div>
          <h3 class="brief-doc-title" style="margin:0 0 6px;">Client Clarification Questions</h3>
          <label class="copy-options-toggle">
            <input type="checkbox" id="toggle-copy-options" ${state.includeOptionsInCopy ? "checked" : ""}>
            <span>Include suggested reply choices when copying</span>
          </label>
        </div>
        <div class="btn-row">
          <button type="button" id="copy-q-email" class="btn-secondary">${ICONS.copy} <span>Copy for Email</span></button>
          <button type="button" id="copy-q-chat" class="btn-secondary">${ICONS.copy} <span>Copy for Chat</span></button>
          <button type="button" id="copy-q-md" class="btn-secondary">${ICONS.copy} <span>Copy Markdown</span></button>
          <button type="button" id="download-q-md" class="btn-secondary"><span>Download .md</span></button>
        </div>
      </div>

      ${cardsHtml}

      <form id="add-question-form" class="add-row-form">
        <select id="new-q-tier" class="inline-select" aria-label="Question priority">
          <option value="blocker">Ask First — Blocker</option>
          <option value="clarify">Good to Clarify</option>
        </select>
        <input type="text" id="new-q-input" class="inline-input" placeholder="Add a custom question for the client..." aria-label="Custom question">
        <button type="submit" class="btn-secondary">+ Add Question</button>
      </form>
    `;

    document.getElementById("toggle-copy-options").addEventListener("change", (e) => {
      state.includeOptionsInCopy = e.target.checked;
      persistState();
    });

    els.panelQuestions.querySelectorAll("[data-q-include]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const idx = Number(cb.dataset.qInclude);
        state.questions[idx].include = cb.checked;
        els.countQuestions.textContent = String(
          state.questions.filter((q) => q.include).length
        );
        persistState();
      });
    });

    els.panelQuestions.querySelectorAll("[data-q-text]").forEach((ta) => {
      ta.addEventListener("input", () => {
        const idx = Number(ta.dataset.qText);
        state.questions[idx].question = ta.value;
        persistState();
      });
    });

    els.panelQuestions.querySelectorAll("[data-q-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.qDel);
        state.questions.splice(idx, 1);
        persistState();
        renderQuestionsPanel();
      });
    });

    document.getElementById("add-question-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("new-q-input");
      const tier = document.getElementById("new-q-tier").value;
      const text = inp.value.trim();
      if (!text) return;
      state.questions.push({
        id: `q-custom-${Date.now()}`,
        tier,
        pillar: "Custom Scope",
        question: text,
        options: [],
        include: true,
        linked_item_id: "",
      });
      persistState();
      renderQuestionsPanel();
    });

    document.getElementById("copy-q-email").addEventListener("click", (e) => {
      copyToClipboard(formatQuestionsText("email"), e.currentTarget, "Email draft copied.");
    });
    document.getElementById("copy-q-chat").addEventListener("click", (e) => {
      copyToClipboard(formatQuestionsText("chat"), e.currentTarget, "Chat message copied.");
    });
    document.getElementById("copy-q-md").addEventListener("click", (e) => {
      copyToClipboard(formatQuestionsText("markdown"), e.currentTarget, "Questions copied as Markdown.");
    });
    document.getElementById("download-q-md").addEventListener("click", () => {
      downloadTextFile("briefready-questions.md", formatQuestionsText("markdown"));
    });
  }

  function renderAllPanels() {
    if (!state.analysis) return;
    renderAuditPanel();
    renderBriefPanel();
    renderQuestionsPanel();
  }

  async function copyToClipboard(text, btnEl, toastMessage) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement("textarea");
        helper.value = text;
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        document.execCommand("copy");
        document.body.removeChild(helper);
      }
      if (btnEl) {
        const label = btnEl.querySelector("span");
        const prev = label ? label.textContent : "";
        btnEl.classList.add("is-copied");
        if (label) label.textContent = "Copied!";
        setTimeout(() => {
          btnEl.classList.remove("is-copied");
          if (label) label.textContent = prev;
        }, 1600);
      }
      showToast(toastMessage);
    } catch (_err) {
      showError("Clipboard copy was blocked by the browser. You can still select and copy text manually.");
    }
  }

  function initStateFromAnalysis(data) {
    state.analysis = data;
    state.userConfirmed = [];
    state.resolvedSourceIds = [];
    state.dismissedMissingIds = [];
    state.briefDraft = { ...data.brief };
    state.checklist = data.checklist.map((item) => ({ ...item }));
    state.questions = data.questions.map((q) => ({ ...q, include: true }));
    state.focusedItemId = null;
    state.openOverrideId = null;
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
      const useLlm = els.useLlmToggle ? els.useLlmToggle.checked : true;
      const resp = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: rawText, use_llm: useLlm }),
      });

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.detail || `Request failed (${resp.status})`);
      }

      const data = await resp.json();
      initStateFromAnalysis(data);

      els.modeQuoteBtn.disabled = false;
      setSourceMode("quote");
      renderSourcePreview();
      renderAllPanels();
      setActiveTab(state.activeTab);
      persistState();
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
    state.userConfirmed = [];
    state.resolvedSourceIds = [];
    state.dismissedMissingIds = [];
    state.briefDraft = null;
    state.checklist = [];
    state.questions = [];
    state.focusedItemId = null;
    state.openOverrideId = null;

    els.rawInput.value = "";
    els.modeQuoteBtn.disabled = true;
    els.countAudit.textContent = "0";
    els.countChecklist.textContent = "0";
    els.countQuestions.textContent = "0";
    els.sampleChips.forEach((c) => c.classList.remove("is-active"));
    localStorage.removeItem(STORAGE_KEY);
    if (els.saveIndicator) els.saveIndicator.classList.add("hidden");
    setSourceMode("edit");
    setActiveTab("audit");
    els.rawInput.focus();
  }

  function restoreFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || !saved.analysis) return;

      els.rawInput.value = saved.rawText || saved.analysis.original_text || "";
      state.analysis = saved.analysis;
      state.userConfirmed = saved.userConfirmed || [];
      state.resolvedSourceIds = saved.resolvedSourceIds || [];
      state.dismissedMissingIds = saved.dismissedMissingIds || [];
      state.briefDraft = saved.briefDraft || { ...saved.analysis.brief };
      state.checklist = saved.checklist || [];
      state.questions = saved.questions || [];
      state.includeOptionsInCopy =
        typeof saved.includeOptionsInCopy === "boolean" ? saved.includeOptionsInCopy : true;

      els.modeQuoteBtn.disabled = false;
      setSourceMode(saved.sourceMode || "quote");
      renderSourcePreview();
      renderAllPanels();
      setActiveTab(saved.activeTab || "audit");
      if (els.saveIndicator) els.saveIndicator.classList.remove("hidden");
    } catch (_err) {
      localStorage.removeItem(STORAGE_KEY);
    }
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

  els.rawInput.addEventListener("input", updateInputMeta);

  els.sampleChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      els.sampleChips.forEach((c) => c.classList.remove("is-active"));
      chip.classList.add("is-active");
      els.rawInput.value = chip.dataset.sampleText || "";
      updateInputMeta();
      runAnalysis();
    });
  });

  restoreFromStorage();
  updateInputMeta();
})();
