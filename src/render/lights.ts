import * as T from 'three';
// The valley has dozens of fires. A fixed pool of real lights follows whichever matter most to the
// camera, so shader cost never changes and nothing recompiles mid-game.
export class Lamp {
  position = new T.Vector3();
  weight = 0;
  slot = -1;
  constructor(
    public color: T.Color,
    public power: number,
    public range: number,
    public host?: T.Object3D,
  ) {}
}
export class LightPool {
  lamps: Lamp[] = [];
  private pool: T.PointLight[] = [];
  private held: (Lamp | undefined)[] = [];
  constructor(root: T.Object3D, count: number) {
    for (let i = 0; i < count; i++) {
      const l = new T.PointLight(0xffffff, 0, 8, 2);
      this.pool.push(l);
      root.add(l);
    }
  }
  /** Fewer lights on slower machines. Changing this recompiles once. */
  limit(count: number) {
    this.pool.forEach((l, i) => {
      l.visible = i < count;
      if (i >= count) {
        this.held[i] = undefined;
        l.intensity = 0;
      }
    });
  }
  add(x: number, y: number, z: number, color: number, power: number, range: number, host?: T.Object3D) {
    const lamp = new Lamp(new T.Color(color), power, range, host);
    lamp.position.set(x, y, z);
    this.lamps.push(lamp);
    return lamp;
  }
  update(eye: T.Vector3, focus: T.Vector3, dt: number) {
    const n = this.pool.filter((l) => l.visible).length;
    const world = new T.Vector3();
    const score = new Map<Lamp, number>();
    for (const l of this.lamps) {
      if (l.power <= 0.01) continue;
      world.copy(l.position);
      if (l.host) {
        if (!l.host.visible) continue;
        l.host.localToWorld(world);
      }
      const d = Math.min(world.distanceTo(focus), world.distanceTo(eye) + 3);
      if (d > 34) continue;
      score.set(l, (l.power * l.range) / (6 + d * d));
    }
    const best = [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)!);
    const keep = new Set(best.slice(0, n));
    // A light only leaves its slot once clearly beaten, then fades out.
    const near = new Set(best.slice(0, n + 2));
    for (let i = 0; i < n; i++) {
      const l = this.pool[i],
        lamp = this.held[i];
      if (lamp && near.has(lamp)) {
        keep.delete(lamp);
        lamp.weight = Math.min(1, lamp.weight + dt * 5);
      } else if (lamp) {
        lamp.weight -= dt * 7;
        if (lamp.weight <= 0) this.held[i] = undefined;
      }
      const cur = this.held[i];
      if (cur) {
        world.copy(cur.position);
        if (cur.host) cur.host.localToWorld(world);
        l.position.copy(world);
        l.color.copy(cur.color);
        l.distance = cur.range;
        l.intensity = cur.power * Math.max(0, cur.weight);
      } else l.intensity = 0;
    }
    for (const lamp of keep) {
      if (this.held.includes(lamp)) continue;
      const free = Array.from({ length: n }, (_, i) => i).find((i) => !this.held[i]);
      if (free === undefined) break;
      lamp.weight = 0;
      this.held[free] = lamp;
    }
  }
}
