import {
  desiredAvailability,
  isOverrideActive,
  mergeAbsences,
  type IdentifiedAbsence,
} from "./volunteerAvailabilityPlan.ts";
import { matchProfiles, type MatchProfile, type ProfileMatch } from "./volunteerSyncMatch.ts";
import type { OutsideAbsence, OutsideVolunteer } from "./volunteerSystemApi.ts";
import { mapOutsideStatus } from "./volunteerStatusMap.ts";

export type PlanProfile = MatchProfile & {
  volunteerStatus: string;
  availability: "available" | "unavailable";
  availableFrom: string | null;
  availabilityOverrideAt: string | null;
  availabilityOverrideAbsenceIds: string[] | null;
};

export type SyncPlanInput = {
  volunteers: OutsideVolunteer[];
  profiles: PlanProfile[];
  absences: OutsideAbsence[];
  today: string;
};

export type LinkEntry = { profile_id: string; callsign: string };
export type StatusEntry = { profile_id: string; callsign: string; volunteer_status: string };
export type AvailabilityEntry = {
  profile_id: string;
  availability: "available" | "unavailable";
  available_from: string | null;
  expected_availability: "available" | "unavailable";
  expected_available_from: string | null;
  expected_override_at: string | null;
  clear_override: boolean;
};
export type AbsenceEntry = { id: string; callsign: string; starts_on: string; ends_on: string };

export type SyncPlan = {
  links: LinkEntry[];
  statuses: StatusEntry[];
  availability: AvailabilityEntry[];
  absences: AbsenceEntry[];
  unknownStatuses: string[];
  counts: { volunteers: number; absences: number };
  notes: {
    ambiguous: string[];
    technical: string[];
    missingLinked: string[];
    phoneMismatch: string[];
  };
};

function normalizeCallsign(callsign: string): string {
  return callsign.trim().toLowerCase();
}

function groupAbsencesByCallsign(absences: OutsideAbsence[]): Map<string, IdentifiedAbsence[]> {
  const groups = new Map<string, IdentifiedAbsence[]>();
  for (const absence of absences) {
    const key = normalizeCallsign(absence.callsign);
    const group = groups.get(key) ?? [];
    group.push({ id: absence.id, from: absence.from, to: absence.to });
    groups.set(key, group);
  }
  return groups;
}

function planLink(match: ProfileMatch<OutsideVolunteer>, profile: PlanProfile): LinkEntry | null {
  if (profile.volunteerSystemCallsign === match.volunteer.callsign) return null;
  return { profile_id: profile.id, callsign: match.volunteer.callsign };
}

function planStatus(
  match: ProfileMatch<OutsideVolunteer>,
  profile: PlanProfile,
): { entry: StatusEntry | null; unknownValue: string | null } {
  const mapped = mapOutsideStatus(match.volunteer.status, match.volunteer.shiftsOnly);
  if (mapped.kind === "keep") return { entry: null, unknownValue: mapped.unknownValue };
  if (mapped.kind === "technical" || mapped.status === profile.volunteerStatus) {
    return { entry: null, unknownValue: null };
  }
  const entry = {
    profile_id: profile.id,
    callsign: match.volunteer.callsign,
    volunteer_status: mapped.status,
  };
  return { entry, unknownValue: null };
}

function planAvailability(
  profile: PlanProfile,
  profileAbsences: IdentifiedAbsence[],
  today: string,
): AvailabilityEntry | null {
  const overrideProfile = {
    availability: profile.availability,
    availableFrom: profile.availableFrom,
    overrideAt: profile.availabilityOverrideAt,
    overrideAbsenceIds: profile.availabilityOverrideAbsenceIds,
  };
  if (isOverrideActive(overrideProfile, profileAbsences, today)) return null;

  const desired = desiredAvailability(mergeAbsences(profileAbsences), today);
  const mustClearOverride = profile.availabilityOverrideAt !== null;
  const alreadyMatches =
    desired.availability === profile.availability && desired.availableFrom === profile.availableFrom;
  if (alreadyMatches && !mustClearOverride) return null;

  return {
    profile_id: profile.id,
    availability: desired.availability,
    available_from: desired.availableFrom,
    expected_availability: profile.availability,
    expected_available_from: profile.availableFrom,
    expected_override_at: profile.availabilityOverrideAt,
    clear_override: mustClearOverride,
  };
}

/** Maps each callsign, trimmed and lower-cased, to the form the volunteer list uses. */
function canonicalCallsigns(volunteers: OutsideVolunteer[]): Map<string, string> {
  return new Map(volunteers.map((volunteer) => [normalizeCallsign(volunteer.callsign), volunteer.callsign]));
}

function toAbsenceEntry(absence: OutsideAbsence, canonical: Map<string, string>): AbsenceEntry {
  const callsign = canonical.get(normalizeCallsign(absence.callsign)) ?? absence.callsign;
  return { id: absence.id, callsign, starts_on: absence.from, ends_on: absence.to };
}

/** Works out the changes only: links, statuses, availability and the absences to store. */
export function buildSyncPlan(input: SyncPlanInput): SyncPlan {
  const matched = matchProfiles(input.volunteers, input.profiles);
  const absencesByCallsign = groupAbsencesByCallsign(input.absences);
  const profilesById = new Map(input.profiles.map((profile) => [profile.id, profile]));
  const canonical = canonicalCallsigns(input.volunteers);

  const plan: SyncPlan = {
    links: [],
    statuses: [],
    availability: [],
    absences: input.absences.map((absence) => toAbsenceEntry(absence, canonical)),
    unknownStatuses: [],
    counts: { volunteers: input.volunteers.length, absences: input.absences.length },
    notes: {
      ambiguous: matched.ambiguous.map((entry) => entry.callsign),
      technical: matched.technical.map((entry) => entry.callsign),
      missingLinked: matched.missingLinked.map((entry) => entry.callsign),
      phoneMismatch: matched.matches.filter((match) => match.phoneMismatch).map((match) => match.volunteer.callsign),
    },
  };

  for (const match of matched.matches) {
    const profile = profilesById.get(match.profileId) as PlanProfile;
    const link = planLink(match, profile);
    if (link) plan.links.push(link);

    const status = planStatus(match, profile);
    if (status.entry) plan.statuses.push(status.entry);
    if (status.unknownValue !== null && !plan.unknownStatuses.includes(status.unknownValue)) {
      plan.unknownStatuses.push(status.unknownValue);
    }

    const profileAbsences = absencesByCallsign.get(normalizeCallsign(match.volunteer.callsign)) ?? [];
    const availability = planAvailability(profile, profileAbsences, input.today);
    if (availability) plan.availability.push(availability);
  }
  return plan;
}
