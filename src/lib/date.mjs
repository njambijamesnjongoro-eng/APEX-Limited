function normalizeDate(date) {
  const value = new Date(date);
  value.setHours(12, 0, 0, 0);
  return value;
}

export function todayISO() {
  return normalizeDate(new Date()).toISOString().slice(0, 10);
}

export function formatDate(date) {
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(normalizeDate(date));
}

export function formatCurrency(amount) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function daysUntil(date) {
  const due = normalizeDate(date);
  const today = normalizeDate(new Date());
  return Math.round((due - today) / 86400000);
}

export function relativeDueLabel(diff) {
  if (diff === 0) {
    return "Due today";
  }
  if (diff < 0) {
    return `${Math.abs(diff)} day${Math.abs(diff) === 1 ? "" : "s"} overdue`;
  }
  return `${diff} day${diff === 1 ? "" : "s"} left`;
}

export function toneFromDiff(diff) {
  if (diff < 0) {
    return "danger";
  }
  if (diff <= 3) {
    return "danger";
  }
  if (diff <= 7) {
    return "warn";
  }
  if (diff <= 30) {
    return "info";
  }
  return "success";
}

export function percentage(value, total) {
  if (!total) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)));
}

export function isAprilToJune(date) {
  const value = normalizeDate(date);
  const month = value.getMonth();
  return month >= 3 && month <= 5;
}

export function currentMonthLabel() {
  return new Intl.DateTimeFormat("en-KE", {
    month: "long",
    year: "numeric",
  }).format(new Date());
}

export function addCycle(dateString, frequency) {
  const value = normalizeDate(dateString);
  const lookup = {
    weekly: 7,
    "bi-weekly": 14,
  };

  if (lookup[frequency]) {
    value.setDate(value.getDate() + lookup[frequency]);
    return value.toISOString().slice(0, 10);
  }

  const monthLookup = {
    monthly: 1,
    quarterly: 3,
    "bi-annual": 6,
    annual: 12,
    triennial: 36,
  };

  if (monthLookup[frequency]) {
    value.setMonth(value.getMonth() + monthLookup[frequency]);
    return value.toISOString().slice(0, 10);
  }

  return value.toISOString().slice(0, 10);
}
