// The new-customer visit reminder (Arabic then English). The WhatsApp template
// takes the values below in this order; the manual message in the app is the
// same text (src/utils/visitReminder.js builds its values).
const BRANCH_EN = {
  AL_SHATI: "Al Shatee", AL_NAEEM: "Al Naeem", AL_SALAMA_GIRLS: "Al Salamah", AL_ZAHRA: "Al Zahraa",
  AL_MOHAMMADIA: "Al Muhammadiyah", DOWN_TOWN_BOYS: "Downtown - Boys", DOWN_TOWN_GIRLS: "Downtown - Girls", AL_SALAMA_BOYS: "Al Salamah 2",
};
const ZONE = "Asia/Riyadh";

function reminderValues(visit, branchName, appUrl) {
  const at = new Date(visit.at.toMillis());
  const fmt = (locale, options) => new Intl.DateTimeFormat(locale, { timeZone: ZONE, ...options }).format(at);
  const day = { weekday: "long", day: "numeric", month: "long", year: "numeric" };
  const [h, m] = fmt("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number);
  const timeAr = `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "صباحًا" : h === 12 ? "ظهرًا" : "مساءً"}`;
  const branchAr = String(branchName || "").replace(/^\s*فرع\s+/, "");
  const link = `${appUrl}/visit-change/${visit.id}`;
  return {
    parent: visit.parentName || "", branchAr, dateAr: fmt("ar-SA-u-ca-gregory-nu-latn", day), timeAr, link,
    branchEn: BRANCH_EN[visit.branch] || branchAr, dateEn: fmt("en-US", day), timeEn: fmt("en-US", { hour: "numeric", minute: "2-digit" }),
  };
}
const reminderParams = (v) => [v.parent, v.branchAr, v.dateAr, v.timeAr, v.link, v.parent, v.branchEn, v.dateEn, v.timeEn, v.link];

module.exports = { reminderValues, reminderParams };
