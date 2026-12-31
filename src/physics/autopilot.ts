import { clamp, wrapAngle } from '../core/math';
import type { Track } from '../track/track';
import type { Kart, KartInput } from './kart';

/** Einfacher Fahrer für automatische Tests (?auto) – noch keine Renn-KI. */
export function autopilot(kart: Kart, track: Track, opts = { drift: true, line: 0 }): KartInput {
  const v = Math.max(kart.speed, 4);
  const w = kart.where;
  const look = 5 + v * 0.55;
  const p = track.pos(w.s + look, opts.line);
  const want = Math.atan2(p.x - kart.pos.x, p.z - kart.pos.z);
  const dir = v > 5 ? Math.atan2(kart.vel.x, kart.vel.z) : Math.atan2(kart.fwd.x, kart.fwd.z);
  const err = wrapAngle(want - dir); // + = nach links
  const curv = track.at(w.s + v * 0.5).curv;
  const drift = opts.drift && (kart.drifting ? Math.abs(curv) > 0.012 : Math.abs(curv) > 0.028) && kart.grounded;
  const vmax = Math.sqrt((17 * track.gripScale) / Math.max(Math.abs(track.at(w.s + v * 0.9).curv), 0.005));
  let steer = clamp(-err * 3.2, -1, 1);
  if (drift && !kart.drifting) steer = -Math.sign(curv);
  return { steer, brake: v > vmax * 1.12, drift };
}
