/**
 * Longest gear description the catalog form will save. Anything past this is
 * cut off on save, so the form shows the limit and the field enforces it.
 * The database column itself is plain text with no length rule.
 */
export const GEAR_DESCRIPTION_MAX = 1000;
