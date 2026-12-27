/** What a vehicle's odometer counts. Saved readings are raw, in this unit; total_km is always km. */
export type OdometerUnit = "km" | "mi";

/** Anything that is not "mi" counts km, so a missing value works as it did before miles. */
export function odometerUnitOf(value: unknown): OdometerUnit {
  return value === "mi" ? "mi" : "km";
}

export type SavedReport = {
  status: string;
  /** Digits only. */
  plate: string;
  odometer_unit: unknown;
};

/**
 * The unit that readings typed for this vehicle will be saved in. A finished report keeps
 * the unit it was typed in for its own vehicle, the same rule as set_responder_odometer_unit
 * in the database.
 */
export function odometerUnitForReport(
  vehicle: { plate: string; odometer_unit: unknown },
  saved: SavedReport,
): OdometerUnit {
  const keepsSavedUnit = saved.status === "done" && saved.plate === vehicle.plate;
  return odometerUnitOf(keepsSavedUnit ? saved.odometer_unit : vehicle.odometer_unit);
}
