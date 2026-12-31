export function labToday(date = new Date()) {
  return date.toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
}

export function currentLabYear() {
  return labToday().slice(0, 4);
}

// Yıl sonunda açılan analizlerin terminleri sonraki yıla sarkabilir.
export function labTerminYears(currentYear = Number(currentLabYear()), first = 2024) {
  const last = Math.max(2027, currentYear + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => String(first + i));
}
