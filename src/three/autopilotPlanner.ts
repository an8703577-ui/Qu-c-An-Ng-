import * as THREE from "three";
import type { ArenaMap, ArenaTheme } from "../types/jetbot";
import type { ObstacleBox, PatrolDrone } from "./buildArena";

export interface AutopilotPlanInput {
  arenaMap: ArenaMap;
  arenaTheme: ArenaTheme;
  arenaRadius: number;
  gazeboHalfSize: number;
  trackHalfW: number;
  trackLengthHalf: number;
  botX: number;
  botZ: number;
  botYaw: number;
  linearVel: number;
  angularVel: number;
  goalX: number;
  goalZ: number;
  isStationGoal: boolean;
  obstacles: ObstacleBox[];
  patrols: PatrolDrone[];
  prevSteer: number;
  dt: number;
}

export interface AutopilotPlanOutput {
  throttle: number;
  steer: number;
  minImmediateMargin: number;
  lookaheadX: number;
  lookaheadZ: number;
  yieldingToMovingObstacle: boolean;
}

const BOT_RADIUS = 2.35;
const MAX_SPEED = 6.4;
const MAX_TURN = 2.2;

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function distPointToAABB(px: number, pz: number, box: ObstacleBox): number {
  const cx = THREE.MathUtils.clamp(px, box.x - box.halfW, box.x + box.halfW);
  const cz = THREE.MathUtils.clamp(pz, box.z - box.halfD, box.z + box.halfD);
  return Math.hypot(px - cx, pz - cz);
}

function distToBoundary(
  px: number,
  pz: number,
  arenaMap: ArenaMap,
  arenaTheme: ArenaTheme,
  arenaRadius: number,
  gazeboHalfSize: number,
  trackHalfW: number,
  trackLengthHalf: number,
): number {
  if (arenaMap === "track") {
    return Math.min(trackHalfW - Math.abs(px), trackLengthHalf - Math.abs(pz));
  }
  if (arenaTheme === "gazebo") {
    return Math.min(
      gazeboHalfSize - Math.abs(px),
      gazeboHalfSize - Math.abs(pz),
    );
  }
  return arenaRadius - Math.hypot(px, pz);
}

export class AutopilotPlanner {
  private cachedPath: Array<{ x: number; z: number }> = [];
  private replanTimer = 0;
  private lastGoalX = Infinity;
  private lastGoalZ = Infinity;
  private lastMap: ArenaMap | null = null;
  private stallTimer = 0;
  private stallCheckX = 0;
  private stallCheckZ = 0;
  private stallCheckInit = false;
  private escapeTimer = 0;
  private escapeDir = 1;

  reset(): void {
    this.cachedPath = [];
    this.replanTimer = 0;
    this.lastGoalX = Infinity;
    this.lastGoalZ = Infinity;
    this.stallTimer = 0;
    this.stallCheckInit = false;
    this.escapeTimer = 0;
  }

  private runAStar(
    input: AutopilotPlanInput,
    minPassDist: number,
  ): Array<{ x: number; z: number }> | null {
    const {
      arenaMap,
      arenaTheme,
      arenaRadius,
      gazeboHalfSize,
      trackHalfW,
      trackLengthHalf,
      botX,
      botZ,
      goalX,
      goalZ,
      isStationGoal,
      obstacles,
    } = input;

    const halfX =
      arenaMap === "track"
        ? trackHalfW
        : arenaTheme === "gazebo"
          ? gazeboHalfSize
          : arenaRadius;
    const halfZ =
      arenaMap === "track"
        ? trackLengthHalf
        : arenaTheme === "gazebo"
          ? gazeboHalfSize
          : arenaRadius;

    const cellSize = arenaMap === "track" ? 2.5 : 1.35;
    const cols = Math.max(8, Math.floor((halfX * 2) / cellSize));
    const rows = Math.max(8, Math.floor((halfZ * 2) / cellSize));
    const totalCells = cols * rows;

    const toCol = (x: number) =>
      THREE.MathUtils.clamp(Math.floor((x + halfX) / cellSize), 0, cols - 1);
    const toRow = (z: number) =>
      THREE.MathUtils.clamp(Math.floor((z + halfZ) / cellSize), 0, rows - 1);
    const toWorldX = (c: number) => -halfX + (c + 0.5) * cellSize;
    const toWorldZ = (r: number) => -halfZ + (r + 0.5) * cellSize;

    const startCol = toCol(botX);
    const startRow = toRow(botZ);
    const goalCol = toCol(goalX);
    const goalRow = toRow(goalZ);
    const startIdx = startRow * cols + startCol;
    const goalIdx = goalRow * cols + goalCol;

    // Identify target station's small center pedestal so A* can reach the docking zone
    let ignoredStationIdx = -1;
    if (isStationGoal) {
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        if (Math.hypot(ob.x - goalX, ob.z - goalZ) < 1.2) {
          ignoredStationIdx = i;
          break;
        }
      }
    }

    const cellCost = new Float32Array(totalCells);

    for (let r = 0; r < rows; r++) {
      const wz = toWorldZ(r);
      for (let c = 0; c < cols; c++) {
        const wx = toWorldX(c);
        const idx = r * cols + c;

        if (idx === startIdx || idx === goalIdx) {
          cellCost[idx] = 1.0;
          continue;
        }

        let minClear = distToBoundary(
          wx,
          wz,
          arenaMap,
          arenaTheme,
          arenaRadius,
          gazeboHalfSize,
          trackHalfW,
          trackLengthHalf,
        );

        if (minClear < minPassDist) {
          cellCost[idx] = Infinity;
          continue;
        }

        for (let o = 0; o < obstacles.length; o++) {
          if (o === ignoredStationIdx) continue;
          const ob = obstacles[o];
          if (
            Math.abs(wx - ob.x) > ob.halfW + 10 ||
            Math.abs(wz - ob.z) > ob.halfD + 10
          ) {
            continue;
          }
          const d = distPointToAABB(wx, wz, ob);
          if (d < minClear) {
            minClear = d;
            if (minClear < minPassDist) break;
          }
        }

        if (minClear < minPassDist) {
          cellCost[idx] = Infinity;
        } else {
          // Strongly reward wide open lanes
          const preferred = arenaMap === "track" ? 8.5 : 6.8;
          const penalty =
            minClear < preferred ? (preferred - minClear) * 2.1 : 0;
          cellCost[idx] = 1.0 + penalty;
        }
      }
    }

    const gScore = new Float32Array(totalCells).fill(Infinity);
    const fScore = new Float32Array(totalCells).fill(Infinity);
    const cameFrom = new Int32Array(totalCells).fill(-1);
    const closed = new Uint8Array(totalCells);

    const heapIdx: number[] = [];
    const heapPush = (node: number) => {
      heapIdx.push(node);
      let i = heapIdx.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (fScore[heapIdx[p]] <= fScore[heapIdx[i]]) break;
        const tmp = heapIdx[p];
        heapIdx[p] = heapIdx[i];
        heapIdx[i] = tmp;
        i = p;
      }
    };
    const heapPop = (): number => {
      const top = heapIdx[0];
      const last = heapIdx.pop()!;
      if (heapIdx.length > 0) {
        heapIdx[0] = last;
        let i = 0;
        const n = heapIdx.length;
        while (true) {
          let smallest = i;
          const l = i * 2 + 1;
          const r = l + 1;
          if (l < n && fScore[heapIdx[l]] < fScore[heapIdx[smallest]]) {
            smallest = l;
          }
          if (r < n && fScore[heapIdx[r]] < fScore[heapIdx[smallest]]) {
            smallest = r;
          }
          if (smallest === i) break;
          const tmp = heapIdx[i];
          heapIdx[i] = heapIdx[smallest];
          heapIdx[smallest] = tmp;
          i = smallest;
        }
      }
      return top;
    };

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(goalCol - startCol, goalRow - startRow);
    heapPush(startIdx);

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ];

    let found = false;
    while (heapIdx.length > 0) {
      const curr = heapPop();
      if (curr === goalIdx) {
        found = true;
        break;
      }
      if (closed[curr]) continue;
      closed[curr] = 1;

      const cr = Math.floor(curr / cols);
      const cc = curr % cols;

      for (let d = 0; d < 8; d++) {
        const dc = dirs[d][0];
        const dr = dirs[d][1];
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;

        const nIdx = nr * cols + nc;
        if (closed[nIdx]) continue;

        const cCost = cellCost[nIdx];
        if (!Number.isFinite(cCost)) continue;

        if (dc !== 0 && dr !== 0) {
          if (
            !Number.isFinite(cellCost[cr * cols + nc]) ||
            !Number.isFinite(cellCost[nr * cols + cc])
          ) {
            continue;
          }
        }

        const tentativeG = gScore[curr] + dirs[d][2] * cCost;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = curr;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] =
            tentativeG + Math.hypot(goalCol - nc, goalRow - nr) * 1.05;
          heapPush(nIdx);
        }
      }
    }

    if (!found) return null;

    const rawPath: Array<{ x: number; z: number }> = [];
    let cur = goalIdx;
    while (cur !== -1) {
      const r = Math.floor(cur / cols);
      const c = cur % cols;
      rawPath.push({ x: toWorldX(c), z: toWorldZ(r) });
      if (cur === startIdx) break;
      cur = cameFrom[cur];
    }
    rawPath.reverse();

    const smoothed: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < rawPath.length; i++) {
      if (i === 0 || i === rawPath.length - 1) {
        smoothed.push(rawPath[i]);
      } else {
        smoothed.push({
          x: (rawPath[i - 1].x + rawPath[i].x * 2 + rawPath[i + 1].x) * 0.25,
          z: (rawPath[i - 1].z + rawPath[i].z * 2 + rawPath[i + 1].z) * 0.25,
        });
      }
    }
    smoothed[smoothed.length - 1] = { x: goalX, z: goalZ };
    return smoothed;
  }

  private computeGlobalPath(input: AutopilotPlanInput): void {
    const strictDist =
      input.arenaMap === "track" ? BOT_RADIUS + 1.0 : BOT_RADIUS + 0.6;
    const relaxedDist = BOT_RADIUS + 0.2;
    const path =
      this.runAStar(input, strictDist) ??
      this.runAStar(input, relaxedDist) ?? [{ x: input.goalX, z: input.goalZ }];
    this.cachedPath = path;
  }

  step(input: AutopilotPlanInput): AutopilotPlanOutput {
    const {
      arenaMap,
      arenaTheme,
      arenaRadius,
      gazeboHalfSize,
      trackHalfW,
      trackLengthHalf,
      botX,
      botZ,
      botYaw,
      linearVel,
      angularVel,
      goalX,
      goalZ,
      isStationGoal,
      obstacles,
      patrols,
      prevSteer,
      dt,
    } = input;

    this.replanTimer -= dt;
    const goalMoved =
      Math.hypot(goalX - this.lastGoalX, goalZ - this.lastGoalZ) > 2.5;
    if (
      this.cachedPath.length === 0 ||
      this.replanTimer <= 0 ||
      goalMoved ||
      this.lastMap !== arenaMap
    ) {
      this.computeGlobalPath(input);
      this.replanTimer = 0.45;
      this.lastGoalX = goalX;
      this.lastGoalZ = goalZ;
      this.lastMap = arenaMap;
    }

    const distToGoal = Math.hypot(goalX - botX, goalZ - botZ);

    // Filter static obstacles nearby
    const nearbyObstacles: ObstacleBox[] = [];
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      if (
        isStationGoal &&
        distToGoal < 8.5 &&
        Math.hypot(ob.x - goalX, ob.z - goalZ) < 1.2
      ) {
        continue;
      }
      if (
        Math.abs(ob.x - botX) <= ob.halfW + 30 &&
        Math.abs(ob.z - botZ) <= ob.halfD + 30
      ) {
        nearbyObstacles.push(ob);
      }
    }

    const lineClearStatic = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      minMargin: number,
    ): boolean => {
      const dist = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(2, Math.ceil(dist / 1.1));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const px = x0 + (x1 - x0) * t;
        const pz = z0 + (z1 - z0) * t;
        const bMargin =
          distToBoundary(
            px,
            pz,
            arenaMap,
            arenaTheme,
            arenaRadius,
            gazeboHalfSize,
            trackHalfW,
            trackLengthHalf,
          ) - BOT_RADIUS;
        if (bMargin < minMargin) return false;
        for (let i = 0; i < nearbyObstacles.length; i++) {
          if (
            distPointToAABB(px, pz, nearbyObstacles[i]) - BOT_RADIUS <
            minMargin
          ) {
            return false;
          }
        }
      }
      return true;
    };

    // Pick farthest visible waypoint along cached A* path (up to ~14m)
    let closestIdx = 0;
    let closestD2 = Infinity;
    for (let i = 0; i < this.cachedPath.length; i++) {
      const p = this.cachedPath[i];
      const d2 = (p.x - botX) ** 2 + (p.z - botZ) ** 2;
      if (d2 < closestD2) {
        closestD2 = d2;
        closestIdx = i;
      }
    }

    let lookahead =
      this.cachedPath[Math.min(this.cachedPath.length - 1, closestIdx + 2)] ??
      { x: goalX, z: goalZ };
    const maxLookDist = arenaMap === "track" ? 16 : 13;
    for (let i = closestIdx; i < this.cachedPath.length; i++) {
      const p = this.cachedPath[i];
      const d = Math.hypot(p.x - botX, p.z - botZ);
      if (d > maxLookDist && i > closestIdx + 1) break;
      if (lineClearStatic(botX, botZ, p.x, p.z, 0.35)) {
        lookahead = p;
      } else if (i > closestIdx + 1) {
        break;
      }
    }
    if (isStationGoal && distToGoal < 6.0) {
      lookahead = { x: goalX, z: goalZ };
    }

    const evalMarginAt = (px: number, pz: number, futureT: number): number => {
      let margin =
        distToBoundary(
          px,
          pz,
          arenaMap,
          arenaTheme,
          arenaRadius,
          gazeboHalfSize,
          trackHalfW,
          trackLengthHalf,
        ) - BOT_RADIUS;

      for (let i = 0; i < nearbyObstacles.length; i++) {
        const d = distPointToAABB(px, pz, nearbyObstacles[i]) - BOT_RADIUS;
        if (d < margin) margin = d;
      }

      for (let i = 0; i < patrols.length; i++) {
        const p = patrols[i];
        const futPhase =
          p.stunTimer > 0 ? p.phase : p.phase + futureT * p.speed;
        const offset = Math.sin(futPhase) * p.range;
        const fx = p.originX + (p.axis === "x" ? offset : 0);
        const fz = p.originZ + (p.axis === "z" ? offset : 0);
        const d = Math.hypot(px - fx, pz - fz) - (BOT_RADIUS + p.radius);
        if (d < margin) margin = d;
      }

      return margin;
    };

    const minImmediateMargin = evalMarginAt(botX, botZ, 0);

    // 1) MOVING-OBSTACLE YIELD & SAFE PASS (on Race Track):
    // When an active moving patrol drone is crossing or blocking JetBot's path ahead,
    // cleanly STOP and wait for it to pass out of the corridor, then resume safely!
    const fwdX = Math.sin(botYaw);
    const fwdZ = Math.cos(botYaw);
    let yieldingToMovingObstacle = false;

    for (let i = 0; i < patrols.length; i++) {
      const p = patrols[i];
      if (p.stunTimer > 0) continue; // Stunned drone is stationary -> steer around it normally

      const dx = p.x - botX;
      const dz = p.z - botZ;
      const fwdProj = dx * fwdX + dz * fwdZ;
      if (fwdProj < -1.2 || fwdProj > 13.5) continue;

      const safeLaneHalfW = BOT_RADIUS + p.radius + 2.5; // ~6.1m clearance zone
      const latNow = -dx * fwdZ + dz * fwdX;
      const velDeriv = Math.cos(p.phase) * p.range * p.speed;
      const pvx = p.axis === "x" ? velDeriv : 0;
      const pvz = p.axis === "z" ? velDeriv : 0;
      const latVel = -pvx * fwdZ + pvz * fwdX;

      // Check if drone is inside our forward corridor now or about to enter within 1.4s
      const insideNow = Math.abs(latNow) < safeLaneHalfW;
      const movingTowardPath = latNow * latVel < 0;
      const latIn1_2s = latNow + latVel * 1.2;
      const crossesSoon =
        movingTowardPath &&
        (Math.abs(latIn1_2s) < safeLaneHalfW || latNow * latIn1_2s <= 0);

      // Don't freeze if drone is already past the edge and moving cleanly away
      const movingCleanlyAway =
        !insideNow && latNow * latVel >= 0 && Math.abs(latNow) >= safeLaneHalfW;

      if ((insideNow || crossesSoon) && !movingCleanlyAway) {
        yieldingToMovingObstacle = true;
        break;
      }
    }

    if (yieldingToMovingObstacle) {
      this.stallTimer = 0;
      return {
        throttle: 0,
        steer: 0,
        minImmediateMargin,
        lookaheadX: lookahead.x,
        lookaheadZ: lookahead.z,
        yieldingToMovingObstacle: true,
      };
    }

    // 2) ANTI-STALL / ANTI-SPIN WATCHDOG (prevents getting stuck spinning in Vòng đua)
    if (!this.stallCheckInit) {
      this.stallCheckX = botX;
      this.stallCheckZ = botZ;
      this.stallCheckInit = true;
    }
    this.stallTimer += dt;
    if (this.stallTimer >= 1.6) {
      const moved = Math.hypot(botX - this.stallCheckX, botZ - this.stallCheckZ);
      this.stallCheckX = botX;
      this.stallCheckZ = botZ;
      this.stallTimer = 0;
      if (moved < 0.7 && distToGoal > 4.6) {
        const frontM = evalMarginAt(botX + fwdX * 2.5, botZ + fwdZ * 2.5, 0.2);
        const backM = evalMarginAt(botX - fwdX * 2.5, botZ - fwdZ * 2.5, 0.2);
        this.escapeDir = backM > frontM ? -1 : 1;
        this.escapeTimer = 0.75;
        this.computeGlobalPath(input);
      }
    }

    const lookYaw = Math.atan2(lookahead.x - botX, lookahead.z - botZ);
    const lookDiff = wrapAngle(lookYaw - botYaw);

    if (this.escapeTimer > 0) {
      this.escapeTimer = Math.max(0, this.escapeTimer - dt);
      const steerSign = lookDiff >= 0 ? 1 : -1;
      return {
        throttle: this.escapeDir * 0.55,
        steer: steerSign * 0.85,
        minImmediateMargin,
        lookaheadX: lookahead.x,
        lookaheadZ: lookahead.z,
        yieldingToMovingObstacle: false,
      };
    }

    // 3) TARGET-HEADING ARC ROLLOUT (no 277-degree constant-steer overspin!)
    // Each candidate specifies a desired heading offset relative to current botYaw;
    // the simulated robot turns smoothly toward candYaw and then drives straight.
    const angleOffsetsDeg = [
      0, 14, -14, 28, -28, 45, -45, 65, -65, 90, -90, 120, -120,
    ];
    const sharpTurnNeeded = Math.abs(lookDiff) > 1.05;
    const throttleCandidates = sharpTurnNeeded
      ? [0.46, 0.24]
      : [0.96, 0.72, 0.44, 0.22];

    let bestScore = -Infinity;
    let bestThrottle = 0;
    let bestSteer = 0;
    let foundSafeForward = false;

    const simStepDt = 0.22;
    const simSteps = 9; // ~2.0s kinematic lookahead
    const startDistToLook = Math.hypot(lookahead.x - botX, lookahead.z - botZ);

    for (let tIdx = 0; tIdx < throttleCandidates.length; tIdx++) {
      const candThrottle = throttleCandidates[tIdx];

      for (let aIdx = 0; aIdx < angleOffsetsDeg.length; aIdx++) {
        const candOffsetRad = (angleOffsetsDeg[aIdx] * Math.PI) / 180;
        const candTargetYaw = wrapAngle(botYaw + candOffsetRad);

        let simX = botX;
        let simZ = botZ;
        let simYaw = botYaw;
        let simVel = linearVel;
        let simAng = angularVel;
        let trajMinMargin = Infinity;

        for (let k = 1; k <= simSteps; k++) {
          const futT = k * simStepDt;
          const yawErr = wrapAngle(candTargetYaw - simYaw);
          const desiredSteer = THREE.MathUtils.clamp(yawErr * 1.9, -1, 1);

          simVel = THREE.MathUtils.damp(
            simVel,
            candThrottle * MAX_SPEED,
            8.5,
            simStepDt,
          );
          simAng = THREE.MathUtils.damp(
            simAng,
            desiredSteer * MAX_TURN,
            10.5,
            simStepDt,
          );
          simYaw = wrapAngle(simYaw + simAng * simStepDt);
          simX += Math.sin(simYaw) * simVel * simStepDt;
          simZ += Math.cos(simYaw) * simVel * simStepDt;

          const m = evalMarginAt(simX, simZ, futT);
          if (m < trajMinMargin) trajMinMargin = m;
          if (trajMinMargin < 0.2) break;
        }

        const minReqMargin = isStationGoal && distToGoal < 6.5 ? 0.22 : 0.45;
        if (trajMinMargin < minReqMargin) continue;

        foundSafeForward = true;

        const endDistToLook = Math.hypot(lookahead.x - simX, lookahead.z - simZ);
        const progressScore = (startDistToLook - endDistToLook) * 1.8;
        const headingAlign = Math.cos(wrapAngle(lookYaw - candTargetYaw)) * 3.4;
        const clearanceScore = Math.min(trajMinMargin, 5.5) * 1.95;
        const speedScore = candThrottle * 1.5;

        const immediateSteer = THREE.MathUtils.clamp(
          candOffsetRad * 1.9,
          -1,
          1,
        );
        const smoothPenalty = Math.abs(immediateSteer - prevSteer) * 0.45;

        const totalScore =
          progressScore +
          headingAlign +
          clearanceScore +
          speedScore -
          smoothPenalty;

        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestThrottle = candThrottle;
          bestSteer = immediateSteer;
        }
      }
    }

    // 4) Escape / tight-pivot fallback if every forward arc is too close to an obstacle
    if (!foundSafeForward) {
      if (Math.abs(lookDiff) > 0.95 && minImmediateMargin > 0.35) {
        // Rotate cleanly toward the visible path first without sliding into walls
        bestThrottle = 0;
        bestSteer = lookDiff >= 0 ? 1.0 : -1.0;
      } else {
        let bestEscapeScore = -Infinity;
        const escapePairs: Array<[number, number]> = [
          [0, 1.0],
          [0, -1.0],
          [-0.5, 0.9],
          [-0.5, -0.9],
          [-0.7, 0],
        ];
        for (let i = 0; i < escapePairs.length; i++) {
          const [candThrottle, candSteer] = escapePairs[i];
          let simX = botX;
          let simZ = botZ;
          let simYaw = botYaw;
          let simVel = linearVel;
          let simAng = angularVel;
          let minM = Infinity;

          for (let k = 1; k <= 5; k++) {
            const futT = k * 0.2;
            simVel = THREE.MathUtils.damp(
              simVel,
              candThrottle * MAX_SPEED,
              8.5,
              0.2,
            );
            simAng = THREE.MathUtils.damp(
              simAng,
              candSteer * MAX_TURN,
              10.5,
              0.2,
            );
            simYaw = wrapAngle(simYaw + simAng * 0.2);
            simX += Math.sin(simYaw) * simVel * 0.2;
            simZ += Math.cos(simYaw) * simVel * 0.2;
            const m = evalMarginAt(simX, simZ, futT);
            if (m < minM) minM = m;
          }

          const dirAlign = Math.cos(wrapAngle(lookYaw - simYaw)) * 0.9;
          const score = minM * 4.0 + dirAlign;
          if (score > bestEscapeScore) {
            bestEscapeScore = score;
            bestThrottle = candThrottle;
            bestSteer = candSteer;
          }
        }
      }
    }

    return {
      throttle: bestThrottle,
      steer: bestSteer,
      minImmediateMargin,
      lookaheadX: lookahead.x,
      lookaheadZ: lookahead.z,
      yieldingToMovingObstacle: false,
    };
  }
}
