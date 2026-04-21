import { moduleCatalog, rolePermissions, seedData, statusOptions } from "./data/seed.mjs";
import {
  addCycle,
  currentMonthLabel,
  daysUntil,
  formatCurrency,
  formatDate,
  isAprilToJune,
  percentage,
  relativeDueLabel,
  todayISO,
  toneFromDiff,
} from "./lib/date.mjs";
import { exportCalendar, exportCsv, exportJson } from "./lib/export.mjs";
import { loadState, resetState, saveState } from "./lib/storage.mjs";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function prettyLabel(value) {
  return String(value || "")
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function makeId(prefix) {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function findUser(state, userId) {
  return state.users.find((user) => user.id === userId) || state.users[0];
}

function getPermissions(user) {
  return rolePermissions[user?.role] || rolePermissions.Admin;
}

function filterBySearch(items, search, mapper) {
  if (!search) {
    return items;
  }
  const query = search.trim().toLowerCase();
  return items.filter((item) => mapper(item).toLowerCase().includes(query));
}

function metricCard(label, value, detail, tone = "info") {
  return `
    <article class="metric-card ${tone}">
      <span class="meta">${escapeHtml(label)}</span>
      <div class="value-row">
        <strong>${escapeHtml(value)}</strong>
      </div>
      <span>${escapeHtml(detail)}</span>
    </article>
  `;
}

function badge(label, tone = "info") {
  return `<span class="badge ${tone}">${escapeHtml(label)}</span>`;
}

function emptyState(text) {
  return `<div class="empty-state">${escapeHtml(text)}</div>`;
}

function userName(state, userId) {
  return findUser(state, userId)?.name || "Unassigned";
}

function vendorName(state, vendorId) {
  return state.vendors.find((vendor) => vendor.id === vendorId)?.name || "Internal";
}

function selectOptions(options, selectedValue) {
  return options
    .map(
      (option) => `
        <option value="${escapeHtml(option)}" ${selectedValue === option ? "selected" : ""}>
          ${escapeHtml(prettyLabel(option))}
        </option>
      `
    )
    .join("");
}

function uploadList(documents, emptyLabel = "No uploads yet") {
  if (!documents?.length) {
    return `<span class="subtle">${escapeHtml(emptyLabel)}</span>`;
  }
  return `
    <div class="doc-list">
      ${documents
        .map(
          (document) => `
            <span class="doc-chip">${escapeHtml(document.name)} · ${escapeHtml(
              formatDate(document.uploadedAt)
            )}</span>
          `
        )
        .join("")}
    </div>
  `;
}

function collectionFor(state, name) {
  return state[name];
}

function alertSourceLabel(moduleId) {
  const module = moduleCatalog.find((entry) => entry.id === moduleId);
  return module?.label || prettyLabel(moduleId);
}

function collectTimeline(state) {
  const timeline = [];

  state.complianceItems.forEach((item) => {
    timeline.push({
      id: item.id,
      moduleId: "compliance",
      title: item.title,
      owner: userName(state, item.responsible),
      date: item.nextDue,
      detail: item.category,
    });
  });

  state.certifications.forEach((item) => {
    timeline.push({
      id: item.id,
      moduleId: "certifications",
      title: item.title,
      owner: userName(state, item.responsible),
      date: item.expiryDate,
      detail: `${item.authority} · ${item.category}`,
    });
  });

  state.trainings.forEach((item) => {
    timeline.push({
      id: item.id,
      moduleId: "training",
      title: item.title,
      owner: userName(state, item.responsible),
      date: item.scheduledDate,
      detail: item.provider,
    });
  });

  state.adminTasks.forEach((item) => {
    timeline.push({
      id: item.id,
      moduleId: "admin",
      title: item.title,
      owner: userName(state, item.responsible),
      date: item.nextDue,
      detail: item.frequency,
    });
  });

  state.assets.forEach((item) => {
    timeline.push({
      id: item.id,
      moduleId: "ict",
      title: `${item.name} service`,
      owner: userName(state, item.responsible),
      date: item.nextServiceDate,
      detail: item.category,
    });
  });

  state.subscriptions.forEach((item) => {
    timeline.push({
      id: item.id,
      moduleId: "ict",
      title: `${item.name} billing`,
      owner: userName(state, item.responsible),
      date: item.nextBillingDate,
      detail: item.billingCycle,
    });
  });

  return timeline.sort((left, right) => new Date(left.date) - new Date(right.date));
}

function collectAlerts(state) {
  const alerts = [];
  const pushAlert = (id, moduleId, title, dueDate, detail) => {
    const diff = daysUntil(dueDate);
    if (diff > 30) {
      return;
    }

    const trigger =
      diff < 0
        ? `${Math.abs(diff)} day${Math.abs(diff) === 1 ? "" : "s"} overdue`
        : diff === 0
          ? "Due today"
          : diff === 3 || diff === 7
            ? `${diff}-day reminder`
            : `${diff} day${diff === 1 ? "" : "s"} remaining`;

    alerts.push({
      id,
      moduleId,
      title,
      dueDate,
      diff,
      trigger,
      detail,
      tone: toneFromDiff(diff),
    });
  };

  state.complianceItems.forEach((item) => pushAlert(item.id, "compliance", item.title, item.nextDue, item.category));
  state.certifications.forEach((item) =>
    pushAlert(item.id, "certifications", item.title, item.expiryDate, `${item.authority} renewal`)
  );
  state.subscriptions.forEach((item) =>
    pushAlert(item.id, "ict", `${item.name} payment`, item.nextBillingDate, item.vendor)
  );
  state.adminTasks.forEach((item) => pushAlert(item.id, "admin", item.title, item.nextDue, item.frequency));

  const trainingSnapshot = getTrainingSnapshot(state);
  if (!trainingSnapshot.requirementMet) {
    alerts.push({
      id: "training-quarter",
      moduleId: "training",
      title: "Training and CPD quarter requirement",
      dueDate: `${new Date().getFullYear()}-06-30`,
      diff: daysUntil(`${new Date().getFullYear()}-06-30`),
      trigger: `${trainingSnapshot.scheduledCount}/2 trainings lined up`,
      detail: `Budget used ${formatCurrency(trainingSnapshot.spend)} of ${formatCurrency(
        state.metadata.trainingBudget
      )}`,
      tone: trainingSnapshot.scheduledCount >= 2 ? "success" : "warn",
    });
  }

  return alerts.sort((left, right) => left.diff - right.diff);
}

function getTrainingSnapshot(state) {
  const inWindow = state.trainings.filter((training) => isAprilToJune(training.scheduledDate));
  const spend = inWindow.reduce((sum, training) => sum + Number(training.cost || 0), 0);
  const attendedCount = inWindow.filter((training) =>
    ["attended", "completed"].includes(training.status)
  ).length;
  return {
    scheduledCount: inWindow.length,
    attendedCount,
    spend,
    remaining: state.metadata.trainingBudget - spend,
    requirementMet: inWindow.length >= 2 && spend <= state.metadata.trainingBudget,
  };
}

function getExpenseSnapshot(state) {
  const currentMonth = new Date().getMonth();
  const currentYear = new Date().getFullYear();
  const monthly = state.expenses.filter((expense) => {
    const date = new Date(expense.date);
    return date.getMonth() === currentMonth && date.getFullYear() === currentYear;
  });
  return {
    monthlySpend: monthly.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
    totalSpend: state.expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
  };
}

function getComplianceSnapshot(state) {
  const overdue = state.complianceItems.filter((item) => daysUntil(item.nextDue) < 0).length;
  const dueSoon = state.complianceItems.filter((item) => daysUntil(item.nextDue) >= 0 && daysUntil(item.nextDue) <= 7)
    .length;
  const submitted = state.complianceItems.filter((item) => item.status === "submitted").length;
  return {
    overdue,
    dueSoon,
    submitted,
    total: state.complianceItems.length,
  };
}

function getCertificationSnapshot(state) {
  const expiringSoon = state.certifications.filter((item) => daysUntil(item.expiryDate) <= 45).length;
  const expired = state.certifications.filter((item) => daysUntil(item.expiryDate) < 0).length;
  return {
    expiringSoon,
    expired,
    total: state.certifications.length,
  };
}

function getIctSnapshot(state) {
  return {
    assetsNeedingService: state.assets.filter((asset) => daysUntil(asset.nextServiceDate) <= 30).length,
    monthlySoftware: state.subscriptions.reduce(
      (sum, item) => sum + Number(item.monthlyEquivalent || 0),
      0
    ),
  };
}

function getInsights(state) {
  const compliance = getComplianceSnapshot(state);
  const training = getTrainingSnapshot(state);
  const certifications = getCertificationSnapshot(state);
  const ict = getIctSnapshot(state);

  const insights = [];

  if (compliance.overdue > 0) {
    insights.push({
      title: "Overdue filings need a single owner",
      detail: `${compliance.overdue} compliance item(s) are overdue. Hand them to Operations and Finance in one catch-up sprint this week.`,
    });
  }

  insights.push({
    title: "Bundle monthly statutory work",
    detail:
      "NSSF, SHA, and PAYE all mature on the 9th. Keep one recurring checklist and shared evidence pack instead of three separate follow-ups.",
  });

  if (!training.requirementMet) {
    insights.push({
      title: "Stay ahead of the April to June CPD target",
      detail: `${training.scheduledCount}/2 trainings are on the books and ${formatCurrency(
        Math.max(training.remaining, 0)
      )} remains in the KES 5,000 budget.`,
    });
  }

  if (certifications.expiringSoon > 0) {
    insights.push({
      title: "Renew certifications before tender deadlines compress the team",
      detail: `${certifications.expiringSoon} certification(s) expire within 45 days. Pre-pack the renewal docs now so CR12 and TCC are not scrambled later.`,
    });
  }

  insights.push({
    title: "Protect the ICT stack from silent failures",
    detail: `${ict.assetsNeedingService} asset(s) need service inside the next 30 days. Keep maintenance tied to the same reporting rhythm as subscriptions and backups.`,
  });

  return insights.slice(0, 4);
}

function renderDashboard(state) {
  const compliance = getComplianceSnapshot(state);
  const certification = getCertificationSnapshot(state);
  const training = getTrainingSnapshot(state);
  const expenses = getExpenseSnapshot(state);
  const ict = getIctSnapshot(state);
  const alerts = collectAlerts(state).filter((alert) => !state.ui.dismissedAlerts.includes(alert.id)).slice(0, 6);
  const timeline = collectTimeline(state).slice(0, 8);
  const insights = getInsights(state);

  return `
    <section class="metric-grid">
      ${metricCard("Compliance overdue", `${compliance.overdue}`, `${compliance.dueSoon} due in 7 days`, compliance.overdue ? "danger" : "good")}
      ${metricCard("Certification watchlist", `${certification.expiringSoon}`, `${certification.expired} already expired`, certification.expiringSoon ? "warn" : "good")}
      ${metricCard("Training budget", formatCurrency(training.spend), `${training.scheduledCount} trainings in Apr-Jun`, training.requirementMet ? "good" : "warn")}
      ${metricCard("Monthly ICT burn", formatCurrency(ict.monthlySoftware), `${ict.assetsNeedingService} asset service events due`, "info")}
    </section>

    <section class="dashboard-grid">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Action board</h2>
            <p>Automated in-app reminders based on 7 days, 3 days, due date, and overdue thresholds.</p>
          </div>
        </div>
        <div class="timeline">
          ${
            alerts.length
              ? alerts
                  .map(
                    (alert) => `
                      <div class="timeline-item">
                        <div class="split">
                          <div>
                            <strong>${escapeHtml(alert.title)}</strong>
                            <p>${escapeHtml(alert.detail)} · ${escapeHtml(alertSourceLabel(alert.moduleId))}</p>
                          </div>
                          ${badge(alert.trigger, alert.tone)}
                        </div>
                        <div class="button-row">
                          <span class="pill-note">${escapeHtml(formatDate(alert.dueDate))}</span>
                          <button class="button ghost" data-action="set-module" data-module="${escapeHtml(alert.moduleId)}">Open module</button>
                          <button class="button ghost" data-action="dismiss-alert" data-alert-id="${escapeHtml(alert.id)}">Dismiss</button>
                        </div>
                      </div>
                    `
                  )
                  .join("")
              : emptyState("No active reminders. The alert center will light up again as due dates approach.")
          }
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>AI compliance insights</h2>
            <p>Practical nudges generated from the live tracker data.</p>
          </div>
        </div>
        <div class="insight-grid">
          ${insights
            .map(
              (insight) => `
                <div class="insight-card">
                  <strong>${escapeHtml(insight.title)}</strong>
                  <p>${escapeHtml(insight.detail)}</p>
                </div>
              `
            )
            .join("")}
        </div>
      </article>
    </section>

    <section class="two-column">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Upcoming timeline</h2>
            <p>Cross-module deadlines for compliance, operations, training, and ICT.</p>
          </div>
        </div>
        <div class="timeline">
          ${timeline
            .map((item) => {
              const diff = daysUntil(item.date);
              return `
                <div class="timeline-item">
                  <div class="split">
                    <div>
                      <strong>${escapeHtml(item.title)}</strong>
                      <p>${escapeHtml(item.detail)} · ${escapeHtml(item.owner)}</p>
                    </div>
                    ${badge(relativeDueLabel(diff), toneFromDiff(diff))}
                  </div>
                  <span class="subtle">${escapeHtml(formatDate(item.date))}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Finance and readiness snapshot</h2>
            <p>${escapeHtml(currentMonthLabel())} overview across office support, subscriptions, and training.</p>
          </div>
        </div>
        <div class="mini-grid">
          <div class="mini-card">
            <strong>${escapeHtml(formatCurrency(expenses.monthlySpend))}</strong>
            <p>Current month office and support spend</p>
          </div>
          <div class="mini-card">
            <strong>${escapeHtml(formatCurrency(training.remaining))}</strong>
            <p>Training budget remaining this quarter</p>
          </div>
          <div class="mini-card">
            <strong>${escapeHtml(formatCurrency(ict.monthlySoftware))}</strong>
            <p>Monthly software and connectivity run-rate</p>
          </div>
          <div class="mini-card">
            <strong>${escapeHtml(String(compliance.submitted))}</strong>
            <p>Items currently submitted and waiting filing evidence</p>
          </div>
        </div>
      </article>
    </section>
  `;
}

function renderCompliance(state) {
  const filtered = filterBySearch(state.complianceItems, state.ui.search, (item) =>
    [item.title, item.category, item.frequency, item.notes, userName(state, item.responsible)].join(" ")
  );

  return `
    <article class="panel">
      <div class="panel-header">
        <div>
          <h2>Core compliance tracker</h2>
          <p>Mark recurring tasks as completed to automatically roll the next due date forward.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Due date</th>
              <th>Frequency</th>
              <th>Responsible</th>
              <th>Status</th>
              <th>Checklist</th>
              <th>Documents</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length
                ? filtered
                    .map((item) => {
                      const diff = daysUntil(item.nextDue);
                      return `
                        <tr>
                          <td>
                            <div class="cell-stack">
                              <strong>${escapeHtml(item.title)}</strong>
                              <span class="subtle">${escapeHtml(item.category)}</span>
                              <span class="subtle">${escapeHtml(item.notes)}</span>
                            </div>
                          </td>
                          <td>
                            <div class="cell-stack">
                              <span>${escapeHtml(formatDate(item.nextDue))}</span>
                              ${badge(relativeDueLabel(diff), toneFromDiff(diff))}
                            </div>
                          </td>
                          <td>${escapeHtml(prettyLabel(item.frequency))}</td>
                          <td>
                            <select class="table-select" data-collection="complianceItems" data-id="${escapeHtml(item.id)}" data-field="responsible">
                              ${state.users
                                .map(
                                  (user) => `
                                    <option value="${escapeHtml(user.id)}" ${item.responsible === user.id ? "selected" : ""}>
                                      ${escapeHtml(user.name)}
                                    </option>
                                  `
                                )
                                .join("")}
                            </select>
                          </td>
                          <td>
                            <select class="table-select" data-collection="complianceItems" data-id="${escapeHtml(item.id)}" data-field="status">
                              ${selectOptions(statusOptions.compliance, item.status)}
                            </select>
                          </td>
                          <td>
                            <div class="tag-list">
                              ${item.requiredDocs.map((entry) => badge(entry, "info")).join("")}
                            </div>
                          </td>
                          <td>
                            ${uploadList(item.documents)}
                            <div class="field">
                              <input type="file" multiple data-upload-collection="complianceItems" data-id="${escapeHtml(item.id)}" />
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join("")
                : `<tr><td colspan="7">${emptyState("No compliance items match the current search.")}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </article>

    <article class="panel">
      <div class="panel-header">
        <div>
          <h2>Add compliance item</h2>
          <p>Use this for new licenses, filings, renewals, or one-off governance commitments.</p>
        </div>
      </div>
      <form data-form="add-compliance" class="form-grid">
        <div class="field">
          <label for="compliance-title">Item</label>
          <input id="compliance-title" name="title" required />
        </div>
        <div class="field">
          <label for="compliance-category">Category</label>
          <input id="compliance-category" name="category" required placeholder="Tax, Licensing, Registration" />
        </div>
        <div class="field">
          <label for="compliance-date">Due date</label>
          <input id="compliance-date" name="nextDue" type="date" required />
        </div>
        <div class="field">
          <label for="compliance-frequency">Frequency</label>
          <select id="compliance-frequency" name="frequency">
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="bi-annual">Bi-annual</option>
            <option value="annual">Annual</option>
            <option value="triennial">Triennial</option>
          </select>
        </div>
        <div class="field">
          <label for="compliance-owner">Responsible</label>
          <select id="compliance-owner" name="responsible">
            ${state.users
              .map(
                (user) => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.name)}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="field full">
          <label for="compliance-notes">Notes</label>
          <textarea id="compliance-notes" name="notes" placeholder="Describe the filing rule, evidence needed, or approval path."></textarea>
        </div>
        <div class="button-row">
          <button class="button" type="submit">Add item</button>
        </div>
      </form>
    </article>
  `;
}

function renderCertifications(state) {
  const filtered = filterBySearch(state.certifications, state.ui.search, (item) =>
    [item.title, item.authority, item.category, item.notes, userName(state, item.responsible)].join(" ")
  );

  return `
    <section class="metric-grid">
      ${metricCard("Active certificates", `${state.certifications.filter((item) => item.status === "valid").length}`, "Valid and ready for tender support", "good")}
      ${metricCard("Renewal due", `${state.certifications.filter((item) => item.status === "renewal due").length}`, "Start document collection now", "warn")}
      ${metricCard("Expired", `${state.certifications.filter((item) => item.status === "expired").length}`, "Needs urgent rectification", "danger")}
      ${metricCard("Document checklist items", `${state.certifications.reduce((sum, item) => sum + item.checklist.length, 0)}`, "Evidence points across all certifications", "info")}
    </section>

    <section class="three-column">
      ${
        filtered.length
          ? filtered
              .map((item) => {
                const diff = daysUntil(item.expiryDate);
                return `
                  <article class="panel">
                    <div class="panel-header">
                      <div>
                        <h2>${escapeHtml(item.title)}</h2>
                        <p>${escapeHtml(item.authority)} · ${escapeHtml(item.category)}</p>
                      </div>
                      ${badge(relativeDueLabel(diff), toneFromDiff(diff))}
                    </div>
                    <div class="stack">
                      <div class="split">
                        <span class="subtle">Expiry</span>
                        <strong>${escapeHtml(formatDate(item.expiryDate))}</strong>
                      </div>
                      <div class="field">
                        <label>Status</label>
                        <select data-collection="certifications" data-id="${escapeHtml(item.id)}" data-field="status">
                          ${selectOptions(statusOptions.certifications, item.status)}
                        </select>
                      </div>
                      <div class="field">
                        <label>Responsible</label>
                        <select data-collection="certifications" data-id="${escapeHtml(item.id)}" data-field="responsible">
                          ${state.users
                            .map(
                              (user) => `
                                <option value="${escapeHtml(user.id)}" ${item.responsible === user.id ? "selected" : ""}>
                                  ${escapeHtml(user.name)}
                                </option>
                              `
                            )
                            .join("")}
                        </select>
                      </div>
                      <div>
                        <span class="meta">Checklist</span>
                        <div class="tag-list">
                          ${item.checklist.map((entry) => badge(entry, "info")).join("")}
                        </div>
                      </div>
                      <div>
                        <span class="meta">Uploads</span>
                        ${uploadList(item.documents, "Upload renewal evidence and certificates here.")}
                        <div class="field">
                          <input type="file" multiple data-upload-collection="certifications" data-id="${escapeHtml(item.id)}" />
                        </div>
                      </div>
                      <p>${escapeHtml(item.notes)}</p>
                    </div>
                  </article>
                `;
              })
              .join("")
          : emptyState("No certifications match the current search.")
      }
    </section>
  `;
}

function renderTraining(state) {
  const snapshot = getTrainingSnapshot(state);
  const filtered = filterBySearch(state.trainings, state.ui.search, (item) =>
    [item.title, item.provider, item.notes, userName(state, item.responsible)].join(" ")
  );
  const budgetProgress = percentage(snapshot.spend, state.metadata.trainingBudget);

  return `
    <section class="metric-grid">
      ${metricCard("Trainings in Apr-Jun", `${snapshot.scheduledCount}`, "Target is at least 2", snapshot.scheduledCount >= 2 ? "good" : "warn")}
      ${metricCard("Attended or completed", `${snapshot.attendedCount}`, "Sessions with evidence already captured", snapshot.attendedCount ? "good" : "info")}
      ${metricCard("Budget used", formatCurrency(snapshot.spend), `${formatCurrency(snapshot.remaining)} remaining`, snapshot.remaining >= 0 ? "info" : "danger")}
      ${metricCard("Compliance status", snapshot.requirementMet ? "On track" : "Needs action", "Budget ceiling KES 5,000", snapshot.requirementMet ? "good" : "warn")}
    </section>

    <article class="panel">
      <div class="panel-header">
        <div>
          <h2>Quarter training plan</h2>
          <p>At least two trainings must land between April and June, while total spend stays within KES 5,000.</p>
        </div>
      </div>
      <div class="progress ${snapshot.remaining < 0 ? "danger" : budgetProgress > 85 ? "warn" : ""}">
        <span style="width: ${budgetProgress}%"></span>
      </div>
      <div class="three-column" style="margin-top: 16px;">
        ${
          filtered.length
            ? filtered
                .map(
                  (item) => `
                    <div class="mini-card">
                      <strong>${escapeHtml(item.title)}</strong>
                      <p>${escapeHtml(item.provider)} · ${escapeHtml(formatDate(item.scheduledDate))}</p>
                      <div class="field">
                        <label>Status</label>
                        <select data-collection="trainings" data-id="${escapeHtml(item.id)}" data-field="status">
                          ${selectOptions(statusOptions.training, item.status)}
                        </select>
                      </div>
                      <p>Cost: ${escapeHtml(formatCurrency(item.cost))} · Attendees: ${escapeHtml(String(item.attendees))}</p>
                      ${uploadList(item.certificationUploads, "Add attendance evidence or certificates.")}
                      <div class="field">
                        <input type="file" multiple data-upload-collection="trainings" data-id="${escapeHtml(item.id)}" data-upload-field="certificationUploads" />
                      </div>
                    </div>
                  `
                )
                .join("")
            : emptyState("No trainings match the current search.")
        }
      </div>
    </article>

    <article class="panel">
      <div class="panel-header">
        <div>
          <h2>Schedule training</h2>
          <p>Add another CPD or skills session and keep the quarter budget visible.</p>
        </div>
      </div>
      <form data-form="add-training" class="form-grid compact">
        <div class="field">
          <label for="training-title">Training title</label>
          <input id="training-title" name="title" required />
        </div>
        <div class="field">
          <label for="training-provider">Provider</label>
          <input id="training-provider" name="provider" required />
        </div>
        <div class="field">
          <label for="training-date">Scheduled date</label>
          <input id="training-date" name="scheduledDate" type="date" required />
        </div>
        <div class="field">
          <label for="training-cost">Cost</label>
          <input id="training-cost" name="cost" type="number" min="0" step="100" required />
        </div>
        <div class="field">
          <label for="training-attendees">Attendees</label>
          <input id="training-attendees" name="attendees" type="number" min="1" step="1" required />
        </div>
        <div class="field">
          <label for="training-owner">Responsible</label>
          <select id="training-owner" name="responsible">
            ${state.users
              .map((user) => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.name)}</option>`)
              .join("")}
          </select>
        </div>
        <div class="field full">
          <label for="training-notes">Notes</label>
          <textarea id="training-notes" name="notes" placeholder="Learning goal, evidence expected, or certification details."></textarea>
        </div>
        <div class="button-row">
          <button class="button" type="submit">Add training</button>
        </div>
      </form>
    </article>
  `;
}

function renderAdmin(state) {
  const filteredTasks = filterBySearch(state.adminTasks, state.ui.search, (item) =>
    [item.title, item.frequency, item.logs.join(" "), vendorName(state, item.vendorId), userName(state, item.responsible)].join(" ")
  );
  const expenses = filterBySearch(state.expenses, state.ui.search, (item) =>
    [item.description, item.category, vendorName(state, item.vendorId)].join(" ")
  );
  const snapshot = getExpenseSnapshot(state);

  return `
    <section class="metric-grid">
      ${metricCard("Recurring admin tasks", `${state.adminTasks.length}`, "Cleaning, supplies, utilities, and maintenance", "info")}
      ${metricCard("Open vendor relationships", `${state.vendors.length}`, "Vendors tracked with contacts and notes", "good")}
      ${metricCard("Monthly office spend", formatCurrency(snapshot.monthlySpend), "Current month logged costs", "warn")}
      ${metricCard("Maintenance log entries", `${state.maintenanceLog.length}`, "Recent admin and facility support activity", "info")}
    </section>

    <section class="two-column">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Recurring needs and maintenance</h2>
            <p>Recurring office administration tasks with vendors, owners, and running logs.</p>
          </div>
        </div>
        <div class="list">
          ${
            filteredTasks.length
              ? filteredTasks
                  .map((item) => {
                    const diff = daysUntil(item.nextDue);
                    return `
                      <div class="list-item">
                        <div class="split">
                          <div>
                            <strong>${escapeHtml(item.title)}</strong>
                            <p>${escapeHtml(prettyLabel(item.frequency))} · ${escapeHtml(vendorName(state, item.vendorId))}</p>
                          </div>
                          ${badge(relativeDueLabel(diff), toneFromDiff(diff))}
                        </div>
                        <div class="field">
                          <label>Status</label>
                          <select data-collection="adminTasks" data-id="${escapeHtml(item.id)}" data-field="status">
                            ${selectOptions(statusOptions.adminTasks, item.status)}
                          </select>
                        </div>
                        <p>Estimated cost: ${escapeHtml(formatCurrency(item.estimatedCost))} · Owner: ${escapeHtml(
                          userName(state, item.responsible)
                        )}</p>
                        <div class="tag-list">
                          ${item.logs.map((entry) => badge(entry, "info")).join("")}
                        </div>
                      </div>
                    `;
                  })
                  .join("")
              : emptyState("No office tasks match the current search.")
          }
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Vendors and expense log</h2>
            <p>Track who supports the office and what the company is spending.</p>
          </div>
        </div>
        <div class="list">
          ${state.vendors
            .map(
              (vendor) => `
                <div class="list-item">
                  <strong>${escapeHtml(vendor.name)}</strong>
                  <p>${escapeHtml(vendor.category)} · ${escapeHtml(vendor.contact)} · ${escapeHtml(vendor.email)}</p>
                  <span class="subtle">${escapeHtml(vendor.notes)}</span>
                </div>
              `
            )
            .join("")}
        </div>
        <div class="table-wrap" style="margin-top: 18px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Category</th>
                <th>Vendor</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${
                expenses.length
                  ? expenses
                      .map(
                        (expense) => `
                          <tr>
                            <td>${escapeHtml(formatDate(expense.date))}</td>
                            <td>${escapeHtml(expense.description)}</td>
                            <td>${escapeHtml(expense.category)}</td>
                            <td>${escapeHtml(vendorName(state, expense.vendorId))}</td>
                            <td>${escapeHtml(formatCurrency(expense.amount))}</td>
                          </tr>
                        `
                      )
                      .join("")
                  : `<tr><td colspan="5">${emptyState("No expenses match the current search.")}</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </article>
    </section>

    <article class="panel">
      <div class="panel-header">
        <div>
          <h2>Log office expense</h2>
          <p>Capture recurring support costs, utilities, and maintenance spend.</p>
        </div>
      </div>
      <form data-form="add-expense" class="form-grid compact">
        <div class="field">
          <label for="expense-description">Description</label>
          <input id="expense-description" name="description" required />
        </div>
        <div class="field">
          <label for="expense-category">Category</label>
          <input id="expense-category" name="category" required />
        </div>
        <div class="field">
          <label for="expense-vendor">Vendor</label>
          <select id="expense-vendor" name="vendorId">
            <option value="">Internal</option>
            ${state.vendors
              .map((vendor) => `<option value="${escapeHtml(vendor.id)}">${escapeHtml(vendor.name)}</option>`)
              .join("")}
          </select>
        </div>
        <div class="field">
          <label for="expense-amount">Amount</label>
          <input id="expense-amount" name="amount" type="number" min="0" step="100" required />
        </div>
        <div class="field">
          <label for="expense-date">Date</label>
          <input id="expense-date" name="date" type="date" required />
        </div>
        <div class="button-row">
          <button class="button" type="submit">Add expense</button>
        </div>
      </form>
    </article>
  `;
}

function renderIct(state) {
  const filteredAssets = filterBySearch(state.assets, state.ui.search, (item) =>
    [item.name, item.category, item.location, item.notes, userName(state, item.responsible)].join(" ")
  );
  const filteredSubscriptions = filterBySearch(state.subscriptions, state.ui.search, (item) =>
    [item.name, item.vendor, item.billingCycle, userName(state, item.responsible)].join(" ")
  );

  return `
    <section class="metric-grid">
      ${metricCard("Tracked assets", `${state.assets.length}`, "Servers, printers, CCTV, and network gear", "info")}
      ${metricCard("Maintenance due", `${state.assets.filter((asset) => asset.status === "maintenance due").length}`, "Assets needing attention right now", "warn")}
      ${metricCard("Active subscriptions", `${state.subscriptions.length}`, "Connectivity and software services", "good")}
      ${metricCard("Monthly subscription cost", formatCurrency(state.subscriptions.reduce((sum, item) => sum + item.monthlyEquivalent, 0)), "Recurring operational technology spend", "info")}
    </section>

    <section class="two-column">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Asset register</h2>
            <p>Hardware ownership, service windows, and operational status.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Location</th>
                <th>Responsible</th>
                <th>Next service</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${
                filteredAssets.length
                  ? filteredAssets
                      .map((item) => {
                        const diff = daysUntil(item.nextServiceDate);
                        return `
                          <tr>
                            <td>
                              <div class="cell-stack">
                                <strong>${escapeHtml(item.name)}</strong>
                                <span class="subtle">${escapeHtml(item.category)}</span>
                                <span class="subtle">${escapeHtml(item.notes)}</span>
                              </div>
                            </td>
                            <td>${escapeHtml(item.location)}</td>
                            <td>${escapeHtml(userName(state, item.responsible))}</td>
                            <td>
                              <div class="cell-stack">
                                <span>${escapeHtml(formatDate(item.nextServiceDate))}</span>
                                ${badge(relativeDueLabel(diff), toneFromDiff(diff))}
                              </div>
                            </td>
                            <td>
                              <select class="table-select" data-collection="assets" data-id="${escapeHtml(item.id)}" data-field="status">
                                ${selectOptions(statusOptions.assets, item.status)}
                              </select>
                            </td>
                          </tr>
                        `;
                      })
                      .join("")
                  : `<tr><td colspan="5">${emptyState("No assets match the current search.")}</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Subscriptions and billing</h2>
            <p>Internet, productivity tools, hosting, and annual renewals in one place.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Vendor</th>
                <th>Billing cycle</th>
                <th>Next bill</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${
                filteredSubscriptions.length
                  ? filteredSubscriptions
                      .map((item) => {
                        const diff = daysUntil(item.nextBillingDate);
                        return `
                          <tr>
                            <td>${escapeHtml(item.name)}</td>
                            <td>${escapeHtml(item.vendor)}</td>
                            <td>${escapeHtml(prettyLabel(item.billingCycle))}</td>
                            <td>
                              <div class="cell-stack">
                                <span>${escapeHtml(formatDate(item.nextBillingDate))}</span>
                                ${badge(relativeDueLabel(diff), toneFromDiff(diff))}
                              </div>
                            </td>
                            <td>${escapeHtml(formatCurrency(item.amount))}</td>
                            <td>
                              <select class="table-select" data-collection="subscriptions" data-id="${escapeHtml(item.id)}" data-field="status">
                                ${selectOptions(statusOptions.subscriptions, item.status)}
                              </select>
                            </td>
                          </tr>
                        `;
                      })
                      .join("")
                  : `<tr><td colspan="6">${emptyState("No subscriptions match the current search.")}</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </article>
    </section>

    <article class="panel">
      <div class="panel-header">
        <div>
          <h2>Add ICT asset</h2>
          <p>Extend the register with new hardware and service schedules.</p>
        </div>
      </div>
      <form data-form="add-asset" class="form-grid compact">
        <div class="field">
          <label for="asset-name">Asset name</label>
          <input id="asset-name" name="name" required />
        </div>
        <div class="field">
          <label for="asset-category">Category</label>
          <input id="asset-category" name="category" required />
        </div>
        <div class="field">
          <label for="asset-location">Location</label>
          <input id="asset-location" name="location" required />
        </div>
        <div class="field">
          <label for="asset-service-date">Next service date</label>
          <input id="asset-service-date" name="nextServiceDate" type="date" required />
        </div>
        <div class="field">
          <label for="asset-owner">Responsible</label>
          <select id="asset-owner" name="responsible">
            ${state.users.map((user) => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.name)}</option>`).join("")}
          </select>
        </div>
        <div class="field full">
          <label for="asset-notes">Notes</label>
          <textarea id="asset-notes" name="notes" placeholder="Serial number, support plan, or maintenance note."></textarea>
        </div>
        <div class="button-row">
          <button class="button" type="submit">Add asset</button>
        </div>
      </form>
    </article>
  `;
}

function renderReports(state) {
  const compliance = getComplianceSnapshot(state);
  const training = getTrainingSnapshot(state);
  const expenses = getExpenseSnapshot(state);
  const totalStatutory = state.complianceItems.filter((item) => item.category === "Statutory").length;
  const closedStatutory = state.complianceItems.filter(
    (item) => item.category === "Statutory" && item.status === "submitted"
  ).length;
  const trainingCompletion = percentage(training.scheduledCount, 2);

  return `
    <section class="two-column">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Compliance reporting</h2>
            <p>Measure execution health, due-date risk, and filing readiness.</p>
          </div>
          <div class="panel-actions">
            <button class="button secondary" data-action="export-compliance-csv">Export compliance CSV</button>
            <button class="button secondary" data-action="export-calendar">Export calendar file</button>
          </div>
        </div>
        <div class="stack">
          <div>
            <div class="split">
              <strong>Overdue load</strong>
              <span>${escapeHtml(String(compliance.overdue))} item(s)</span>
            </div>
            <div class="progress ${compliance.overdue ? "danger" : ""}">
              <span style="width: ${percentage(compliance.overdue, compliance.total)}%"></span>
            </div>
          </div>
          <div>
            <div class="split">
              <strong>Monthly statutory completion</strong>
              <span>${escapeHtml(String(closedStatutory))}/${escapeHtml(String(totalStatutory || 1))}</span>
            </div>
            <div class="progress ${closedStatutory < totalStatutory ? "warn" : ""}">
              <span style="width: ${percentage(closedStatutory, totalStatutory || 1)}%"></span>
            </div>
          </div>
          <div class="list">
            ${state.complianceItems.slice(0, 5).map((item) => `
              <div class="list-item">
                <strong>${escapeHtml(item.title)}</strong>
                <p>${escapeHtml(item.category)} · ${escapeHtml(formatDate(item.nextDue))} · ${escapeHtml(userName(state, item.responsible))}</p>
              </div>
            `).join("")}
          </div>
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Finance and training reporting</h2>
            <p>Track recurring spend and learning outcomes side by side.</p>
          </div>
          <div class="panel-actions">
            <button class="button secondary" data-action="export-expense-csv">Export expense CSV</button>
            <button class="button secondary" data-action="export-backup">Export full backup</button>
          </div>
        </div>
        <div class="stack">
          <div>
            <div class="split">
              <strong>Training target progress</strong>
              <span>${escapeHtml(String(training.scheduledCount))}/2 sessions</span>
            </div>
            <div class="progress ${training.requirementMet ? "" : "warn"}">
              <span style="width: ${trainingCompletion}%"></span>
            </div>
          </div>
          <div class="mini-grid">
            <div class="mini-card">
              <strong>${escapeHtml(formatCurrency(expenses.totalSpend))}</strong>
              <p>Total logged office and support spend</p>
            </div>
            <div class="mini-card">
              <strong>${escapeHtml(formatCurrency(training.spend))}</strong>
              <p>Quarter training spend</p>
            </div>
            <div class="mini-card">
              <strong>${escapeHtml(formatCurrency(state.subscriptions.reduce((sum, item) => sum + item.amount, 0)))}</strong>
              <p>Current subscription invoice value mix</p>
            </div>
            <div class="mini-card">
              <strong>${escapeHtml(String(state.assets.length))}</strong>
              <p>Tracked ICT assets in service</p>
            </div>
          </div>
        </div>
      </article>
    </section>
  `;
}

function renderSettings(state, currentUser) {
  const permissions = Object.entries(rolePermissions)
    .map(
      ([role, modules]) => `
        <div class="list-item">
          <strong>${escapeHtml(role)}</strong>
          <p>${escapeHtml(modules.map((entry) => moduleCatalog.find((module) => module.id === entry)?.label || entry).join(", "))}</p>
        </div>
      `
    )
    .join("");

  return `
    <section class="two-column">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Access and notification policy</h2>
            <p>Role-based access is active, and reminder rules are standardized across the system.</p>
          </div>
        </div>
        <div class="stack">
          <div class="list-item">
            <strong>Signed in as ${escapeHtml(currentUser.name)}</strong>
            <p>${escapeHtml(currentUser.role)} · ${escapeHtml(currentUser.department)}</p>
          </div>
          <div class="tag-list">
            ${state.metadata.notificationDays.map((day) => badge(day === 0 ? "Due date" : `${day} day reminder`, "info")).join("")}
            ${badge("Overdue reminder", "danger")}
            ${badge("In-app alert center", "success")}
            ${badge("Email integration planned", "warn")}
          </div>
          <div class="list">
            ${permissions}
          </div>
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2>Company profile and integrations</h2>
            <p>Core company data, export controls, and integration readiness.</p>
          </div>
        </div>
        <div class="stack">
          <div class="list-item">
            <strong>${escapeHtml(state.metadata.company.name)}</strong>
            <p>${escapeHtml(state.metadata.company.office)} · ${escapeHtml(state.metadata.company.county)}</p>
            <p>Reg No: ${escapeHtml(state.metadata.company.registrationNumber)} · KRA PIN: ${escapeHtml(
              state.metadata.company.kraPin
            )}</p>
          </div>
          <div class="list">
            ${state.integrations
              .map(
                (integration) => `
                  <div class="list-item">
                    <div class="split">
                      <strong>${escapeHtml(integration.name)}</strong>
                      ${badge(prettyLabel(integration.status), integration.status === "active" || integration.status === "ready" ? "success" : "warn")}
                    </div>
                    <p>${escapeHtml(integration.detail)}</p>
                  </div>
                `
              )
              .join("")}
          </div>
          <div class="button-row">
            <button class="button secondary" data-action="export-backup">Backup/export</button>
            <button class="button danger" data-action="reset-data">Reset demo data</button>
          </div>
        </div>
      </article>
    </section>
  `;
}

function renderLogin(state) {
  const training = getTrainingSnapshot(seedData);
  return `
    <section class="login-shell">
      <div class="login-grid">
        <article class="hero-card">
          <span class="pill-note">Kenya-ready operations workspace</span>
          <h1>Stay ahead of every filing, renewal, and office obligation.</h1>
          <p>
            A modular business management system with centralized dashboards, compliance tracking,
            document evidence, training oversight, ICT governance, and export-ready reporting.
          </p>
          <div class="hero-kpis">
            <article>
              <span>Tracked obligations</span>
              <strong>${escapeHtml(String(seedData.complianceItems.length + seedData.certifications.length))}</strong>
            </article>
            <article>
              <span>Quarter training budget</span>
              <strong>${escapeHtml(formatCurrency(seedData.metadata.trainingBudget))}</strong>
            </article>
            <article>
              <span>Starter trainings in Apr-Jun</span>
              <strong>${escapeHtml(String(training.scheduledCount))}</strong>
            </article>
          </div>
        </article>

        <article class="login-card">
          <div class="stack">
            <div>
              <h2>Secure demo access</h2>
              <p>Use one of the sample role accounts below to open the system and explore the role-based views.</p>
            </div>
            <form data-form="login" class="stack">
              <div class="field">
                <label for="login-email">Email</label>
                <input id="login-email" name="email" type="email" required />
              </div>
              <div class="field">
                <label for="login-password">Password</label>
                <input id="login-password" name="password" type="password" required />
              </div>
              <div class="button-row">
                <button class="button" type="submit">Sign in</button>
              </div>
            </form>
            <div class="credential-grid">
              ${seedData.users
                .map(
                  (user) => `
                    <div class="credential-card">
                      <strong>${escapeHtml(user.role)} · ${escapeHtml(user.name)}</strong>
                      <span>${escapeHtml(user.email)}</span>
                      <code>${escapeHtml(user.password)}</code>
                      <div class="button-row" style="margin-top: 10px;">
                        <button class="button ghost" data-action="seed-user" data-email="${escapeHtml(user.email)}" data-password="${escapeHtml(user.password)}">Use this account</button>
                      </div>
                    </div>
                  `
                )
                .join("")}
            </div>
          </div>
        </article>
      </div>
    </section>
  `;
}

export function createApp(root) {
  const state = loadState(seedData);
  state.ui = {
    authenticated: false,
    activeModule: "dashboard",
    activeUserId: state.users[0]?.id || "",
    search: "",
    navOpen: false,
    dismissedAlerts: [],
    ...(state.ui || {}),
  };

  function persist() {
    saveState(state);
  }

  function rerender() {
    const currentUser = findUser(state, state.ui.activeUserId);
    const allowedModules = getPermissions(currentUser);
    if (!allowedModules.includes(state.ui.activeModule)) {
      state.ui.activeModule = allowedModules[0];
    }

    if (!state.ui.authenticated) {
      root.innerHTML = renderLogin(state);
      return;
    }

    const alerts = collectAlerts(state).filter((alert) => !state.ui.dismissedAlerts.includes(alert.id));
    const counts = alerts.reduce((accumulator, alert) => {
      accumulator[alert.moduleId] = (accumulator[alert.moduleId] || 0) + 1;
      return accumulator;
    }, {});

    const module = moduleCatalog.find((entry) => entry.id === state.ui.activeModule) || moduleCatalog[0];
    const contentMap = {
      dashboard: renderDashboard(state),
      compliance: renderCompliance(state),
      certifications: renderCertifications(state),
      training: renderTraining(state),
      admin: renderAdmin(state),
      ict: renderIct(state),
      reports: renderReports(state),
      settings: renderSettings(state, currentUser),
    };

    root.innerHTML = `
      <section class="app-shell ${state.ui.navOpen ? "nav-open" : ""}">
        <aside class="sidebar">
          <div class="brand">
            <div class="brand-mark">KE</div>
            <strong>${escapeHtml(state.metadata.company.name)}</strong>
            <span>${escapeHtml(state.metadata.company.office)}</span>
          </div>
          <span class="meta">Role-aware business operations and compliance workspace</span>
          <nav class="nav-list">
            ${moduleCatalog
              .filter((entry) => allowedModules.includes(entry.id))
              .map(
                (entry) => `
                  <button class="nav-button ${state.ui.activeModule === entry.id ? "active" : ""}" data-action="set-module" data-module="${escapeHtml(entry.id)}">
                    <span>
                      <strong>${escapeHtml(entry.label)}</strong>
                      <small>${escapeHtml(entry.blurb)}</small>
                    </span>
                    <span class="nav-count">${escapeHtml(String(counts[entry.id] || 0))}</span>
                  </button>
                `
              )
              .join("")}
          </nav>
          <div class="sidebar-footer">
            <strong>Reminder engine</strong>
            <p class="meta">7 days, 3 days, due date, and overdue alerts are surfaced here and on the dashboard.</p>
          </div>
        </aside>

        <main class="main-shell">
          <div class="topbar">
            <div class="topbar-left">
              <button class="icon-button ghost mobile-only" data-action="toggle-nav">Menu</button>
              <input class="search-input" placeholder="Search current module" value="${escapeHtml(state.ui.search)}" data-action="search" />
            </div>
            <div class="topbar-right">
              <select data-action="switch-user">
                ${state.users
                  .map(
                    (user) => `
                      <option value="${escapeHtml(user.id)}" ${user.id === currentUser.id ? "selected" : ""}>
                        ${escapeHtml(user.name)} · ${escapeHtml(user.role)}
                      </option>
                    `
                  )
                  .join("")}
              </select>
              <button class="button secondary" data-action="export-backup">Backup</button>
              <button class="button ghost" data-action="logout">Log out</button>
            </div>
          </div>

          <header class="page-header">
            <div>
              <h1>${escapeHtml(module.label)}</h1>
              <p>${escapeHtml(module.blurb)}</p>
            </div>
            <div class="button-row">
              <span class="pill-note">${escapeHtml(currentUser.role)}</span>
              <span class="pill-note">${escapeHtml(alerts.length)} active alerts</span>
            </div>
          </header>

          <section class="page-body">
            ${contentMap[state.ui.activeModule]}
          </section>
        </main>
      </section>
    `;
  }

  function updateItem(collectionName, itemId, updater) {
    const collection = collectionFor(state, collectionName);
    const target = collection.find((entry) => entry.id === itemId);
    if (!target) {
      return;
    }
    updater(target);
    persist();
    rerender();
  }

  function handleRecurringCompletion(collectionName, item, value) {
    if (collectionName === "complianceItems" && value === "completed") {
      item.lastCompletedOn = todayISO();
      item.nextDue = addCycle(item.nextDue, item.frequency);
      item.status = "scheduled";
      return true;
    }

    if (collectionName === "adminTasks" && value === "completed") {
      item.lastCompletedOn = todayISO();
      item.nextDue = addCycle(item.nextDue, item.frequency);
      item.status = "scheduled";
      return true;
    }

    if (collectionName === "subscriptions" && value === "paid") {
      item.lastPaidOn = todayISO();
      item.nextBillingDate = addCycle(item.nextBillingDate, item.billingCycle);
      item.status = "active";
      return true;
    }

    return false;
  }

  root.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) {
      return;
    }

    const action = target.dataset.action;

    if (action === "set-module") {
      state.ui.activeModule = target.dataset.module;
      state.ui.navOpen = false;
      persist();
      rerender();
      return;
    }

    if (action === "toggle-nav") {
      state.ui.navOpen = !state.ui.navOpen;
      persist();
      rerender();
      return;
    }

    if (action === "logout") {
      state.ui.authenticated = false;
      state.ui.navOpen = false;
      persist();
      rerender();
      return;
    }

    if (action === "seed-user") {
      const emailInput = root.querySelector("#login-email");
      const passwordInput = root.querySelector("#login-password");
      if (emailInput && passwordInput) {
        emailInput.value = target.dataset.email || "";
        passwordInput.value = target.dataset.password || "";
      }
      return;
    }

    if (action === "dismiss-alert") {
      state.ui.dismissedAlerts = [...new Set([...(state.ui.dismissedAlerts || []), target.dataset.alertId])];
      persist();
      rerender();
      return;
    }

    if (action === "export-backup") {
      exportJson("kenya-business-management-system-backup.json", state);
      return;
    }

    if (action === "export-compliance-csv") {
      exportCsv(
        "compliance-report.csv",
        ["title", "category", "nextDue", "frequency", "responsible", "status"],
        state.complianceItems.map((item) => ({
          title: item.title,
          category: item.category,
          nextDue: item.nextDue,
          frequency: item.frequency,
          responsible: userName(state, item.responsible),
          status: item.status,
        }))
      );
      return;
    }

    if (action === "export-expense-csv") {
      exportCsv(
        "expense-report.csv",
        ["description", "category", "vendor", "amount", "date"],
        state.expenses.map((expense) => ({
          description: expense.description,
          category: expense.category,
          vendor: vendorName(state, expense.vendorId),
          amount: expense.amount,
          date: expense.date,
        }))
      );
      return;
    }

    if (action === "export-calendar") {
      exportCalendar(
        "business-management-calendar.ics",
        collectTimeline(state).map((item) => ({
          id: item.id,
          title: `${item.title} (${alertSourceLabel(item.moduleId)})`,
          description: `${item.detail} · Owner: ${item.owner}`,
          date: item.date,
        }))
      );
      return;
    }

    if (action === "reset-data") {
      const nextState = resetState(seedData);
      Object.keys(state).forEach((key) => delete state[key]);
      Object.assign(state, nextState, {
        ui: {
          authenticated: true,
          activeModule: "dashboard",
          activeUserId: nextState.users[0]?.id || "",
          search: "",
          navOpen: false,
          dismissedAlerts: [],
        },
      });
      persist();
      rerender();
    }
  });

  root.addEventListener("input", (event) => {
    const target = event.target;
    if (target.dataset.action === "search") {
      state.ui.search = target.value;
      persist();
      rerender();
    }
  });

  root.addEventListener("change", (event) => {
    const target = event.target;

    if (target.dataset.action === "switch-user") {
      state.ui.activeUserId = target.value;
      state.ui.navOpen = false;
      persist();
      rerender();
      return;
    }

    if (target.dataset.collection && target.dataset.id && target.dataset.field) {
      updateItem(target.dataset.collection, target.dataset.id, (item) => {
        if (handleRecurringCompletion(target.dataset.collection, item, target.value)) {
          return;
        }
        item[target.dataset.field] = target.value;
      });
      return;
    }

    if (target.dataset.uploadCollection && target.dataset.id) {
      const field = target.dataset.uploadField || "documents";
      updateItem(target.dataset.uploadCollection, target.dataset.id, (item) => {
        item[field] = item[field] || [];
        item[field] = [...item[field], ...Array.from(target.files || []).map((file) => ({
          name: file.name,
          size: file.size,
          uploadedAt: todayISO(),
        }))];
      });
    }
  });

  root.addEventListener("submit", (event) => {
    const form = event.target.closest("form[data-form]");
    if (!form) {
      return;
    }

    event.preventDefault();
    const formData = new FormData(form);
    const formName = form.dataset.form;

    if (formName === "login") {
      const email = String(formData.get("email") || "").trim().toLowerCase();
      const password = String(formData.get("password") || "").trim();
      const user = state.users.find(
        (entry) => entry.email.toLowerCase() === email && entry.password === password
      );
      if (!user) {
        window.alert("The email or password is incorrect. Use one of the demo accounts on the right.");
        return;
      }
      state.ui.authenticated = true;
      state.ui.activeUserId = user.id;
      persist();
      rerender();
      return;
    }

    if (formName === "add-compliance") {
      state.complianceItems.unshift({
        id: makeId("comp"),
        title: String(formData.get("title") || ""),
        category: String(formData.get("category") || ""),
        nextDue: String(formData.get("nextDue") || todayISO()),
        frequency: String(formData.get("frequency") || "annual"),
        responsible: String(formData.get("responsible") || state.users[0]?.id || ""),
        status: "scheduled",
        requiredDocs: [],
        documents: [],
        notes: String(formData.get("notes") || ""),
      });
      form.reset();
      persist();
      rerender();
      return;
    }

    if (formName === "add-training") {
      state.trainings.unshift({
        id: makeId("train"),
        title: String(formData.get("title") || ""),
        provider: String(formData.get("provider") || ""),
        scheduledDate: String(formData.get("scheduledDate") || todayISO()),
        responsible: String(formData.get("responsible") || state.users[0]?.id || ""),
        cost: Number(formData.get("cost") || 0),
        attendees: Number(formData.get("attendees") || 1),
        status: "planned",
        certificationUploads: [],
        notes: String(formData.get("notes") || ""),
      });
      form.reset();
      persist();
      rerender();
      return;
    }

    if (formName === "add-expense") {
      state.expenses.unshift({
        id: makeId("exp"),
        description: String(formData.get("description") || ""),
        category: String(formData.get("category") || ""),
        vendorId: String(formData.get("vendorId") || ""),
        amount: Number(formData.get("amount") || 0),
        date: String(formData.get("date") || todayISO()),
        loggedBy: state.ui.activeUserId,
      });
      form.reset();
      persist();
      rerender();
      return;
    }

    if (formName === "add-asset") {
      state.assets.unshift({
        id: makeId("asset"),
        name: String(formData.get("name") || ""),
        category: String(formData.get("category") || ""),
        location: String(formData.get("location") || ""),
        nextServiceDate: String(formData.get("nextServiceDate") || todayISO()),
        responsible: String(formData.get("responsible") || state.users[0]?.id || ""),
        status: "active",
        monthlyCost: 0,
        notes: String(formData.get("notes") || ""),
      });
      form.reset();
      persist();
      rerender();
    }
  });

  rerender();
}
