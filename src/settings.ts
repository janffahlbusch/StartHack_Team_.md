// "Today" for all date calculations. The case fixes it at 2026-12-05 (README).
// Override with VITE_TODAY in .env.local to test other dates.
export const TODAY: string = import.meta.env.VITE_TODAY ?? "2026-12-05";

// Insurance (OKP) rules from the KLV reference document apply from this date.
export const KLV_VALID_FROM = "2027-01-01";

// Version of the frozen organizer data (cantonal table README).
export const RULES_VERSION = "2026-12-02";
