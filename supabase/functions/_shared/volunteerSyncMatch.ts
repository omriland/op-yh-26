import { mapOutsideStatus } from "./volunteerStatusMap.ts";

export type MatchVolunteer = {
  id: string;
  callsign: string;
  oldCallsigns: string[];
  status: string;
  phone: string;
  shiftsOnly: boolean;
};

export type MatchProfile = {
  id: string;
  callsign: string | null;
  phone: string | null;
  volunteerSystemCallsign: string | null;
  deletedAt: string | null;
  isAppReviewDemo: boolean;
};

export type MatchVia = "link" | "callsign" | "old_callsign";

export type ProfileMatch<V extends MatchVolunteer> = {
  profileId: string;
  volunteer: V;
  via: MatchVia;
  phoneMismatch: boolean;
};

export type MatchResult<V extends MatchVolunteer> = {
  matches: ProfileMatch<V>[];
  ambiguous: { callsign: string }[];
  technical: { callsign: string }[];
  missingLinked: { profileId: string; callsign: string }[];
};

type Resolution<V extends MatchVolunteer> = { volunteer: V; profileId: string; via: MatchVia };

const PHONE_DIGITS_COMPARED = 9;

function normalizeCallsign(callsign: string | null): string {
  return (callsign ?? "").trim().toLowerCase();
}

function lastPhoneDigits(phone: string | null): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.slice(-PHONE_DIGITS_COMPARED);
}

function hasPhoneMismatch(outsidePhone: string, profilePhone: string | null): boolean {
  const outside = lastPhoneDigits(outsidePhone);
  const inside = lastPhoneDigits(profilePhone);
  if (outside === "" || inside === "") return false;
  return outside !== inside;
}

function profilesWithCallsign(
  profiles: MatchProfile[],
  callsign: string,
  readCallsign: (profile: MatchProfile) => string | null,
): MatchProfile[] {
  const wanted = normalizeCallsign(callsign);
  return profiles.filter((profile) => normalizeCallsign(readCallsign(profile)) === wanted);
}

function uniqueProfileIds(profiles: MatchProfile[]): string[] {
  return [...new Set(profiles.map((profile) => profile.id))];
}

/** Profiles whose link already belongs to a volunteer in the outside list. */
function withoutProfilesLinkedToListedVolunteers(
  profiles: MatchProfile[],
  listedCallsigns: Set<string>,
): MatchProfile[] {
  return profiles.filter((profile) => !listedCallsigns.has(normalizeCallsign(profile.volunteerSystemCallsign)));
}

/** Returns the profile ids a volunteer resolves to, by the first rule that finds any. */
function resolveVolunteer(
  volunteer: MatchVolunteer,
  profiles: MatchProfile[],
  listedCallsigns: Set<string>,
): { profileIds: string[]; via: MatchVia } {
  const readLink = (profile: MatchProfile) => profile.volunteerSystemCallsign;
  const readCallsign = (profile: MatchProfile) => profile.callsign;
  const byLink = profilesWithCallsign(profiles, volunteer.callsign, readLink);
  if (byLink.length > 0) return { profileIds: uniqueProfileIds(byLink), via: "link" };
  const unlinkedToOthers = withoutProfilesLinkedToListedVolunteers(profiles, listedCallsigns);
  const byCallsign = profilesWithCallsign(unlinkedToOthers, volunteer.callsign, readCallsign);
  if (byCallsign.length > 0) return { profileIds: uniqueProfileIds(byCallsign), via: "callsign" };
  const byOldCallsign = volunteer.oldCallsigns.flatMap((oldCallsign) =>
    profilesWithCallsign(unlinkedToOthers, oldCallsign, readCallsign),
  );
  return { profileIds: uniqueProfileIds(byOldCallsign), via: "old_callsign" };
}

function groupByProfile<V extends MatchVolunteer>(
  resolutions: Resolution<V>[],
): Map<string, Resolution<V>[]> {
  const groups = new Map<string, Resolution<V>[]>();
  for (const resolution of resolutions) {
    const group = groups.get(resolution.profileId) ?? [];
    group.push(resolution);
    groups.set(resolution.profileId, group);
  }
  return groups;
}

function collectResolutions<V extends MatchVolunteer>(
  volunteers: V[],
  profiles: MatchProfile[],
  listedCallsigns: Set<string>,
  ambiguousCallsigns: Set<string>,
): Resolution<V>[] {
  const resolutions: Resolution<V>[] = [];
  for (const volunteer of volunteers) {
    const { profileIds, via } = resolveVolunteer(volunteer, profiles, listedCallsigns);
    if (profileIds.length > 1) ambiguousCallsigns.add(volunteer.callsign);
    if (profileIds.length === 1) resolutions.push({ volunteer, profileId: profileIds[0], via });
  }
  return resolutions;
}

function toProfileMatches<V extends MatchVolunteer>(
  resolutions: Resolution<V>[],
  matchable: MatchProfile[],
  ambiguousCallsigns: Set<string>,
): ProfileMatch<V>[] {
  const profilesById = new Map(matchable.map((profile) => [profile.id, profile]));
  const matches: ProfileMatch<V>[] = [];
  for (const group of groupByProfile(resolutions).values()) {
    if (group.length > 1) {
      group.forEach((resolution) => ambiguousCallsigns.add(resolution.volunteer.callsign));
      continue;
    }
    const [{ volunteer, profileId, via }] = group;
    const profile = profilesById.get(profileId) as MatchProfile;
    matches.push({ profileId, volunteer, via, phoneMismatch: hasPhoneMismatch(volunteer.phone, profile.phone) });
  }
  return matches;
}

function findMissingLinked<V extends MatchVolunteer>(
  matchable: MatchProfile[],
  matches: ProfileMatch<V>[],
  resolutions: Resolution<V>[],
  ambiguousCallsigns: Set<string>,
): { profileId: string; callsign: string }[] {
  const matchedIds = new Set(matches.map((match) => match.profileId));
  const ambiguousIds = ambiguousProfileIds(resolutions, ambiguousCallsigns);
  return matchable
    .filter((profile) => profile.volunteerSystemCallsign !== null)
    .filter((profile) => !matchedIds.has(profile.id) && !ambiguousIds.has(profile.id))
    .map((profile) => ({ profileId: profile.id, callsign: profile.volunteerSystemCallsign as string }));
}

/** Matches outside volunteers to live Yahpaz profiles. Pure: no writes, no I/O. */
export function matchProfiles<V extends MatchVolunteer>(
  volunteers: V[],
  profiles: MatchProfile[],
): MatchResult<V> {
  const matchable = profiles.filter((profile) => profile.deletedAt === null && !profile.isAppReviewDemo);
  const technical = volunteers.filter((volunteer) => mapOutsideStatus(volunteer.status, false).kind === "technical");
  const regular = volunteers.filter((volunteer) => !technical.includes(volunteer));
  const listedCallsigns = new Set(volunteers.map((volunteer) => normalizeCallsign(volunteer.callsign)));

  const ambiguousCallsigns = new Set<string>();
  const resolutions = collectResolutions(regular, matchable, listedCallsigns, ambiguousCallsigns);
  const matches = toProfileMatches(resolutions, matchable, ambiguousCallsigns);

  return {
    matches,
    ambiguous: [...ambiguousCallsigns].map((callsign) => ({ callsign })),
    technical: technical.map((volunteer) => ({ callsign: volunteer.callsign })),
    missingLinked: findMissingLinked(matchable, matches, resolutions, ambiguousCallsigns),
  };
}

function ambiguousProfileIds<V extends MatchVolunteer>(
  resolutions: Resolution<V>[],
  ambiguousCallsigns: Set<string>,
): Set<string> {
  const ids = resolutions
    .filter((resolution) => ambiguousCallsigns.has(resolution.volunteer.callsign))
    .map((resolution) => resolution.profileId);
  return new Set(ids);
}
