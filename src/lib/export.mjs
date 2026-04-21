function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function quote(value) {
  const safeValue = value == null ? "" : String(value);
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function toIcsDate(dateString) {
  return `${dateString.replaceAll("-", "")}`;
}

function nextDay(dateString) {
  const value = new Date(dateString);
  value.setDate(value.getDate() + 1);
  return value.toISOString().slice(0, 10);
}

export function exportJson(filename, payload) {
  download(filename, JSON.stringify(payload, null, 2), "application/json");
}

export function exportCsv(filename, headers, rows) {
  const lines = [headers.map(quote).join(",")];
  rows.forEach((row) => {
    lines.push(headers.map((header) => quote(row[header])).join(","));
  });
  download(filename, lines.join("\n"), "text/csv;charset=utf-8");
}

export function exportCalendar(filename, items) {
  const events = items
    .map((item) => {
      const date = item.date?.slice(0, 10);
      if (!date) {
        return "";
      }
      return [
        "BEGIN:VEVENT",
        `UID:${item.id}@kenya-bms`,
        `DTSTAMP:${toIcsDate(date)}T080000Z`,
        `DTSTART;VALUE=DATE:${toIcsDate(date)}`,
        `DTEND;VALUE=DATE:${toIcsDate(nextDay(date))}`,
        `SUMMARY:${item.title}`,
        `DESCRIPTION:${item.description || ""}`,
        "END:VEVENT",
      ].join("\n");
    })
    .filter(Boolean)
    .join("\n");

  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kenya Business Management System//EN",
    events,
    "END:VCALENDAR",
  ].join("\n");

  download(filename, calendar, "text/calendar;charset=utf-8");
}
