/** Who a unit broadcast really reached, judged by what each provider answered. */

/** One SMS, email or push to one person, and whether its provider accepted it. */
export type DeliveryAttempt = { userId: string; ok: boolean };

/**
 * Soprano answers HTTP 200 even when it rejects a message. An accepted message
 * is answered with "+OK <message id>" (seen live 2027-01-02: "+OK 149400474").
 * Any other answer counts as rejected.
 */
export function sopranoAcceptedMessage(responseBody: string): boolean {
  return /^\+OK\b/i.test(responseBody.trim());
}

/** People with at least one accepted message. Someone reached twice counts once. */
export function countPeopleReached(attempts: DeliveryAttempt[]): number {
  const reachedUserIds = attempts.filter((attempt) => attempt.ok).map((attempt) => attempt.userId);
  return new Set(reachedUserIds).size;
}
