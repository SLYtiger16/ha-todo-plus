// Conservative suggestions only; callers must show the detected date before saving.
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const asISO = (d) => d.toISOString().slice(0, 10);
function parseISO(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return null;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && asISO(d) === value ? d : null;
}

/**
 * Parse an explicit, trailing "due tomorrow", "due Friday", "due next Friday",
 * "due next week", or "due YYYY-MM-DD". today is HA's local ISO calendar day,
 * not the browser UTC date. Returns null when there is no safe suggestion.
 */
export function parseQuickCapture(input, today) {
  const base = parseISO(today);
  if (!base || typeof input !== "string") return null;
  const match = input.trim().match(/^(.+?)\s+due\s+(today|tomorrow|next week|(?:next )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|\d{4}-\d{2}-\d{2})$/i);
  if (!match) return null;
  const [, title, phrase] = match;
  const part = phrase.toLowerCase();
  const explicit = /^\d/.test(part);
  let day = base;
  if (explicit) {
    day = parseISO(part);
    if (!day) return null;
  } else {
    const next = part.startsWith("next ");
    const weekday = WEEKDAYS.indexOf(next ? part.slice(5) : part);
    let shift = part === "tomorrow" ? 1 : part === "next week" ? 7 : 0;
    if (weekday !== -1) {
      const diff = (weekday - base.getUTCDay() + 7) % 7;
      shift = next ? (diff || 7) + (diff !== 0 && weekday > base.getUTCDay() ? 7 : 0) : diff;
    }
    day.setUTCDate(day.getUTCDate() + shift);
    if (!parseISO(asISO(day))) return null;
  }
  return { title: title.trim(), due: asISO(day) };
}
