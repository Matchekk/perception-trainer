import type {
  Scenario,
  ScenarioParseResult,
  ScenarioValidationIssue,
  ScenarioValidationResult,
  TimeWindow,
  TrajectoryKeyframe,
} from "./types";

export class ScenarioValidationError extends TypeError {
  public readonly issues: readonly ScenarioValidationIssue[];

  public constructor(issues: readonly ScenarioValidationIssue[]) {
    super(`Invalid scenario: ${issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ")}`);
    this.name = "ScenarioValidationError";
    this.issues = issues;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function issue(
  issues: ScenarioValidationIssue[],
  path: string,
  code: ScenarioValidationIssue["code"],
  message: string,
): void {
  issues.push({ path, code, message });
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateVector(value: unknown, path: string, issues: ScenarioValidationIssue[]): void {
  if (!isRecord(value) || !finite(value.x) || !finite(value.y) || !finite(value.z)) {
    issue(issues, path, "invalid_type", "must contain finite x, y and z coordinates");
  }
}

function validateRotation(value: unknown, path: string, issues: ScenarioValidationIssue[]): void {
  if (!isRecord(value) || !finite(value.pitch) || !finite(value.yaw) || !finite(value.roll)) {
    issue(issues, path, "invalid_type", "must contain finite pitch, yaw and roll angles");
  }
}

function validateStringArray(value: unknown, path: string, issues: ScenarioValidationIssue[]): void {
  if (!Array.isArray(value)) {
    issue(issues, path, "invalid_type", "must be an array");
    return;
  }
  value.forEach((entry, index) => {
    if (!nonEmpty(entry)) issue(issues, `${path}[${index}]`, "invalid_value", "must be a non-empty string");
  });
}

function validateNormalized(
  value: unknown,
  path: string,
  issues: ScenarioValidationIssue[],
): void {
  if (!finite(value) || value < 0 || value > 1) {
    issue(issues, path, "out_of_range", "must be between 0 and 1");
  }
}

function validateWindow(
  value: unknown,
  path: string,
  durationMs: number,
  issues: ScenarioValidationIssue[],
): value is TimeWindow {
  if (!isRecord(value) || !finite(value.startMs) || !finite(value.endMs)) {
    issue(issues, path, "invalid_type", "must contain finite startMs and endMs");
    return false;
  }
  if (value.startMs < 0 || value.endMs <= value.startMs || value.endMs > durationMs) {
    issue(issues, path, "invalid_timeline", `must satisfy 0 <= startMs < endMs <= ${durationMs}`);
    return false;
  }
  return true;
}

function validateTrajectory(
  value: unknown,
  path: string,
  durationMs: number,
  issues: ScenarioValidationIssue[],
): value is readonly TrajectoryKeyframe[] {
  if (!Array.isArray(value)) {
    issue(issues, path, "invalid_type", "must be an array");
    return false;
  }
  let previous = -1;
  value.forEach((frame, index) => {
    const framePath = `${path}[${index}]`;
    if (!isRecord(frame) || !finite(frame.atMs)) {
      issue(issues, framePath, "invalid_type", "must contain finite atMs");
      return;
    }
    validateVector(frame.position, `${framePath}.position`, issues);
    if (frame.rotation !== undefined) validateRotation(frame.rotation, `${framePath}.rotation`, issues);
    if (frame.atMs <= previous || frame.atMs < 0 || frame.atMs > durationMs) {
      issue(issues, `${framePath}.atMs`, "invalid_timeline", "must be strictly increasing and within the scenario duration");
    }
    previous = frame.atMs;
  });
  return true;
}

function validateUniqueIds(
  values: unknown,
  path: string,
  issues: ScenarioValidationIssue[],
): ReadonlySet<string> {
  const ids = new Set<string>();
  if (!Array.isArray(values)) {
    issue(issues, path, "invalid_type", "must be an array");
    return ids;
  }
  values.forEach((entry, index) => {
    if (!isRecord(entry) || !nonEmpty(entry.id)) {
      issue(issues, `${path}[${index}].id`, "invalid_value", "must be a non-empty string");
      return;
    }
    if (ids.has(entry.id)) issue(issues, `${path}[${index}].id`, "duplicate_id", `duplicate id '${entry.id}'`);
    ids.add(entry.id);
  });
  return ids;
}

export function validateScenario(input: unknown): ScenarioValidationResult {
  const issues: ScenarioValidationIssue[] = [];
  if (!isRecord(input)) {
    return { success: false, issues: [{ path: "$", code: "invalid_type", message: "must be an object" }] };
  }

  if (input.schemaVersion !== 1) issue(issues, "schemaVersion", "invalid_value", "must equal 1");
  for (const key of ["id", "familyId", "variantId", "title", "description"] as const) {
    if (!nonEmpty(input[key])) issue(issues, key, "invalid_value", "must be a non-empty string");
  }
  const durationMs = finite(input.durationMs) ? input.durationMs : -1;
  if (durationMs <= 0) issue(issues, "durationMs", "out_of_range", "must be a positive finite number");

  validateStringArray(input.tags, "tags", issues);
  validateStringArray(input.targetPositions, "targetPositions", issues);
  const footballPositions = new Set(["GK", "CB", "FB", "WB", "DM", "CM", "AM", "WM", "W", "ST"]);
  if (Array.isArray(input.targetPositions)) input.targetPositions.forEach((position, index) => {
    if (!footballPositions.has(String(position))) issue(issues, `targetPositions[${index}]`, "invalid_value", "contains an unsupported football position");
  });
  if (Array.isArray(input.targetPositions) && input.targetPositions.length === 0) {
    issue(issues, "targetPositions", "invalid_value", "must contain at least one position");
  }

  if (!isRecord(input.environment) || !isRecord(input.environment.pitch)) {
    issue(issues, "environment.pitch", "invalid_type", "must define a pitch");
  } else {
    const pitch = input.environment.pitch;
    if (!finite(pitch.lengthM) || pitch.lengthM <= 0) issue(issues, "environment.pitch.lengthM", "out_of_range", "must be positive");
    if (!finite(pitch.widthM) || pitch.widthM <= 0) issue(issues, "environment.pitch.widthM", "out_of_range", "must be positive");
    if (pitch.surface !== "grass" && pitch.surface !== "artificial") issue(issues, "environment.pitch.surface", "invalid_value", "must be grass or artificial");
    if (input.environment.timeOfDay !== undefined && !["day", "night"].includes(String(input.environment.timeOfDay))) {
      issue(issues, "environment.timeOfDay", "invalid_value", "must be day or night");
    }
    if (input.environment.crowd !== undefined && !["off", "ambient", "pressure"].includes(String(input.environment.crowd))) {
      issue(issues, "environment.crowd", "invalid_value", "must be off, ambient or pressure");
    }
  }

  const actorIds = validateUniqueIds(input.actors, "actors", issues);
  if (Array.isArray(input.actors)) input.actors.forEach((actor, index) => {
    if (!isRecord(actor)) {
      issue(issues, `actors[${index}]`, "invalid_type", "must be an object");
      return;
    }
    if (!["user", "teammate", "opponent", "neutral"].includes(String(actor.team))) {
      issue(issues, `actors[${index}].team`, "invalid_value", "contains an unsupported team");
    }
    if (!footballPositions.has(String(actor.role))) issue(issues, `actors[${index}].role`, "invalid_value", "contains an unsupported football role");
    if (actor.shirtNumber !== undefined && !finite(actor.shirtNumber)) {
      issue(issues, `actors[${index}].shirtNumber`, "invalid_type", "must be a finite number");
    }
    validateVector(actor.startPosition, `actors[${index}].startPosition`, issues);
    if (actor.startRotation !== undefined) validateRotation(actor.startRotation, `actors[${index}].startRotation`, issues);
    validateTrajectory(actor.trajectory, `actors[${index}].trajectory`, durationMs, issues);
  });
  if (Array.isArray(input.actors) && input.actors.filter((actor) => isRecord(actor) && actor.team === "user").length !== 1) {
    issue(issues, "actors", "invalid_value", "must contain exactly one user actor");
  }
  if (isRecord(input.ball)) {
    validateVector(input.ball.startPosition, "ball.startPosition", issues);
    validateTrajectory(input.ball.trajectory, "ball.trajectory", durationMs, issues);
  }
  else issue(issues, "ball", "invalid_type", "must be an object");

  const informationIds = validateUniqueIds(input.relevantInformation, "relevantInformation", issues);
  if (Array.isArray(input.relevantInformation)) input.relevantInformation.forEach((entry, index) => {
    if (!isRecord(entry)) {
      issue(issues, `relevantInformation[${index}]`, "invalid_type", "must be an object");
      return;
    }
    if (!nonEmpty(entry.label)) issue(issues, `relevantInformation[${index}].label`, "invalid_value", "must be a non-empty string");
    if (!["player", "space", "pressure", "passing-lane", "ball", "body-cue"].includes(String(entry.kind))) {
      issue(issues, `relevantInformation[${index}].kind`, "invalid_value", "contains an unsupported information kind");
    }
    if (entry.priority !== "primary" && entry.priority !== "secondary") {
      issue(issues, `relevantInformation[${index}].priority`, "invalid_value", "must be primary or secondary");
    }
    if (entry.position !== undefined) validateVector(entry.position, `relevantInformation[${index}].position`, issues);
    validateWindow(entry.available, `relevantInformation[${index}].available`, durationMs, issues);
    if (entry.actorId !== undefined && (!nonEmpty(entry.actorId) || !actorIds.has(entry.actorId))) {
      issue(issues, `relevantInformation[${index}].actorId`, "unknown_reference", "must reference an existing actor");
    }
  });

  const actionIds = validateUniqueIds(input.validActions, "validActions", issues);
  if (actionIds.size === 0) issue(issues, "validActions", "invalid_value", "must contain at least one football action");
  if (Array.isArray(input.validActions)) input.validActions.forEach((action, index) => {
    if (!isRecord(action)) {
      issue(issues, `validActions[${index}]`, "invalid_type", "must be an object");
      return;
    }
    if (!nonEmpty(action.label) || !nonEmpty(action.outcomeId)) issue(issues, `validActions[${index}]`, "invalid_value", "must define label and outcomeId");
    if (!["pass", "turn", "carry", "hold", "press", "cover", "run"].includes(String(action.kind))) {
      issue(issues, `validActions[${index}].kind`, "invalid_value", "contains an unsupported football action");
    }
    if (typeof action.optimal !== "boolean") issue(issues, `validActions[${index}].optimal`, "invalid_type", "must be boolean");
    if (action.targetPosition !== undefined) validateVector(action.targetPosition, `validActions[${index}].targetPosition`, issues);
    if (action.targetActorId !== undefined && (!nonEmpty(action.targetActorId) || !actorIds.has(action.targetActorId))) {
      issue(issues, `validActions[${index}].targetActorId`, "unknown_reference", "must reference an existing actor");
    }
  });

  if (validateWindow(input.decisionWindow, "decisionWindow", durationMs, issues) && isRecord(input.decisionWindow)) {
    const offeredActionIds = Array.isArray(input.decisionWindow.actionIds) ? input.decisionWindow.actionIds : [];
    if (offeredActionIds.length === 0) {
      issue(issues, "decisionWindow.actionIds", "invalid_value", "must contain at least one action id");
    } else offeredActionIds.forEach((id, index) => {
      if (!nonEmpty(id) || !actionIds.has(id)) issue(issues, `decisionWindow.actionIds[${index}]`, "unknown_reference", "must reference an existing valid action");
    });
    const offered = new Set(offeredActionIds.filter(nonEmpty));
    const hasOptimal = Array.isArray(input.validActions) && input.validActions.some((action) =>
      isRecord(action) && action.optimal === true && nonEmpty(action.id) && offered.has(action.id));
    if (!hasOptimal) issue(issues, "decisionWindow.actionIds", "invalid_value", "must offer at least one optimal action");
  }

  validateUniqueIds(input.scanWindows, "scanWindows", issues);
  if (Array.isArray(input.scanWindows)) input.scanWindows.forEach((window, index) => {
    if (!isRecord(window)) return;
    validateWindow(window, `scanWindows[${index}]`, durationMs, issues);
    if (!["left", "right", "behind", "center", "any"].includes(String(window.direction))) {
      issue(issues, `scanWindows[${index}].direction`, "invalid_value", "contains an unsupported scan direction");
    }
    if (window.minYawDeg !== undefined && (!finite(window.minYawDeg) || window.minYawDeg < 0 || window.minYawDeg > 180)) {
      issue(issues, `scanWindows[${index}].minYawDeg`, "out_of_range", "must be between 0 and 180 degrees");
    }
    if (!Array.isArray(window.informationIds)) issue(issues, `scanWindows[${index}].informationIds`, "invalid_type", "must be an array");
    else window.informationIds.forEach((id, refIndex) => {
      if (!nonEmpty(id) || !informationIds.has(id)) issue(issues, `scanWindows[${index}].informationIds[${refIndex}]`, "unknown_reference", "must reference relevant information");
      const information = Array.isArray(input.relevantInformation)
        ? input.relevantInformation.find((entry) => isRecord(entry) && entry.id === id)
        : undefined;
      if (isRecord(information) && isRecord(information.available) && finite(information.available.startMs) && finite(information.available.endMs) &&
          finite(window.startMs) && finite(window.endMs) &&
          Math.max(information.available.startMs, window.startMs) >= Math.min(information.available.endMs, window.endMs)) {
        issue(issues, `scanWindows[${index}].informationIds[${refIndex}]`, "invalid_timeline", "information is not available during this scan window");
      }
    });
  });

  if (!Array.isArray(input.occlusion)) issue(issues, "occlusion", "invalid_type", "must be an array");
  else input.occlusion.forEach((window, index) => {
    validateWindow(window, `occlusion[${index}]`, durationMs, issues);
    if (!isRecord(window)) return;
    if (!["full", "ball", "actors", "freeze"].includes(String(window.mode))) {
      issue(issues, `occlusion[${index}].mode`, "invalid_value", "contains an unsupported occlusion mode");
    }
    if (window.actorIds !== undefined && !Array.isArray(window.actorIds)) {
      issue(issues, `occlusion[${index}].actorIds`, "invalid_type", "must be an array when provided");
    } else if (Array.isArray(window.actorIds)) window.actorIds.forEach((id, refIndex) => {
        if (!nonEmpty(id) || !actorIds.has(id)) issue(issues, `occlusion[${index}].actorIds[${refIndex}]`, "unknown_reference", "must reference an existing actor");
      });
  });

  if (isRecord(input.decisionWindow) && finite(input.decisionWindow.startMs)) {
    const scanWindows = Array.isArray(input.scanWindows)
      ? input.scanWindows.filter((window): window is Record<string, unknown> => isRecord(window) && finite(window.startMs) && finite(window.endMs))
      : [];
    const occlusions = Array.isArray(input.occlusion)
      ? input.occlusion.filter((window): window is Record<string, unknown> => isRecord(window) && finite(window.startMs) && finite(window.endMs))
      : [];
    const lastScanEnd = scanWindows.reduce((latest, window) => Math.max(latest, window.endMs as number), 0);
    const firstOcclusionStart = occlusions.reduce((earliest, window) => Math.min(earliest, window.startMs as number), Number.POSITIVE_INFINITY);
    const lastOcclusionEnd = occlusions.reduce((latest, window) => Math.max(latest, window.endMs as number), 0);
    if (scanWindows.length > 0 && occlusions.length > 0 && lastScanEnd > firstOcclusionStart) {
      issue(issues, "occlusion", "invalid_timeline", "occlusion must not begin before scanning has finished");
    }
    if (Math.max(lastScanEnd, lastOcclusionEnd) > input.decisionWindow.startMs) {
      issue(issues, "decisionWindow.startMs", "invalid_timeline", "the decision phase must begin after scan and occlusion windows");
    }
  }

  if (!isRecord(input.pressure) || !finite(input.pressure.level) || input.pressure.level < 0 || input.pressure.level > 1) {
    issue(issues, "pressure.level", "out_of_range", "must be between 0 and 1");
  }
  if (isRecord(input.pressure)) {
    if (input.pressure.lives !== undefined && (!Number.isSafeInteger(input.pressure.lives) || (input.pressure.lives as number) <= 0)) {
      issue(issues, "pressure.lives", "out_of_range", "must be a positive integer");
    }
    for (const key of ["scoreVisible", "crowdAudio"] as const) {
      if (input.pressure[key] !== undefined && typeof input.pressure[key] !== "boolean") issue(issues, `pressure.${key}`, "invalid_type", "must be boolean");
    }
    if (input.pressure.match !== undefined) {
      const match = input.pressure.match;
      if (!isRecord(match)) issue(issues, "pressure.match", "invalid_type", "must be an object");
      else {
        for (const key of ["minute", "homeScore", "awayScore"] as const) {
          if (!Number.isSafeInteger(match[key]) || (match[key] as number) < 0) issue(issues, `pressure.match.${key}`, "out_of_range", "must be a non-negative integer");
        }
        if (match.addedMinutes !== undefined && (!Number.isSafeInteger(match.addedMinutes) || (match.addedMinutes as number) < 0)) {
          issue(issues, "pressure.match.addedMinutes", "out_of_range", "must be a non-negative integer");
        }
        if (match.objective !== undefined && !nonEmpty(match.objective)) {
          issue(issues, "pressure.match.objective", "invalid_value", "must be a non-empty string");
        }
      }
    }
  }

  if (!isRecord(input.difficulty)) issue(issues, "difficulty", "invalid_type", "must be an object");
  else {
    if (!["A", "B", "C", "D", "E", "F", "G", "H"].includes(String(input.difficulty.band))) {
      issue(issues, "difficulty.band", "invalid_value", "must be a football complexity band A-H");
    }
    for (const key of ["opponentSpeed", "ballSpeed", "playerMovementSpeed"] as const) {
      const value = input.difficulty[key];
      if (!finite(value) || value <= 0 || value > 4) issue(issues, `difficulty.${key}`, "out_of_range", "must be greater than 0 and at most 4x real-time speed");
    }
    validateNormalized(input.difficulty.sceneComplexity, "difficulty.sceneComplexity", issues);
    for (const key of ["relevantPlayers", "distractors", "memoryDelayMs"] as const) {
      const value = input.difficulty[key];
      if (!Number.isSafeInteger(value) || (value as number) < 0) issue(issues, `difficulty.${key}`, "out_of_range", "must be a non-negative integer");
    }
    const viewingAngle = input.difficulty.viewingAngleDeg;
    if (!finite(viewingAngle) || viewingAngle <= 0 || viewingAngle > 360) issue(issues, "difficulty.viewingAngleDeg", "out_of_range", "must be greater than 0 and at most 360");
  }

  if (!isRecord(input.outcomeWeights)) issue(issues, "outcomeWeights", "invalid_type", "must be an object");
  else {
    const weights = input.outcomeWeights;
    const keys = ["decisionQuality", "decisionSpeed", "scanCoverage", "scanTiming", "anticipation"] as const;
    let sum = 0;
    keys.forEach((key) => {
      const value = weights[key];
      if (!finite(value) || value < 0 || value > 1) issue(issues, `outcomeWeights.${key}`, "out_of_range", "must be between 0 and 1");
      else sum += value;
    });
    if (Math.abs(sum - 1) > 1e-9) issue(issues, "outcomeWeights", "invalid_value", "weights must sum to 1");
  }

  const allowedModules = new Set(["scan", "read", "remember", "decide", "pressure", "endure", "attention"]);
  if (!allowedModules.has(String(input.module))) issue(issues, "module", "invalid_value", "contains an unsupported module");
  const allowedSplits = new Set(["train", "validation", "test", "retention"]);
  if (!allowedSplits.has(String(input.split))) issue(issues, "split", "invalid_value", "must be train, validation, test or retention");

  if (input.module === "scan" && (!Array.isArray(input.scanWindows) || input.scanWindows.length === 0)) {
    issue(issues, "scanWindows", "invalid_value", "scan scenarios require at least one scan window");
  }
  if (input.module === "read" && (!Array.isArray(input.occlusion) || input.occlusion.length === 0)) {
    issue(issues, "occlusion", "invalid_value", "read scenarios require temporal occlusion");
  }

  return { success: issues.length === 0, issues };
}

export function safeParseScenario(input: unknown): ScenarioParseResult {
  const result = validateScenario(input);
  return result.success ? { success: true, data: input as unknown as Scenario } : { success: false, issues: result.issues };
}

export function parseScenario(input: unknown): Scenario {
  const result = safeParseScenario(input);
  if (!result.success) throw new ScenarioValidationError(result.issues);
  return result.data;
}

export const ScenarioSchema = Object.freeze({ parse: parseScenario, safeParse: safeParseScenario });
