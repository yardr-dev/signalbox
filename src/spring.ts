// A spring a value rides to where it is sent: critically damped, so it
// settles without passing its place. Sent somewhere new mid-run it turns
// from where it is, at the speed it has: nothing starts again from a
// standstill. Apple's two figures name it: a damping of 1, and a response,
// the seconds it takes to answer.

// The response of a chip on the plan, in seconds.
export const RESPONSE = 0.42;
// Nearer its place and slower than this, a value is at rest there.
export const NEAR = 0.05;
export const SLOW = 0.5;

export class Sprung {
  // Where it is, where it is sent, and its speed, in units a second.
  at: number;
  to: number;
  v = 0;

  constructor(
    at: number,
    private readonly response = RESPONSE,
  ) {
    this.at = this.to = at;
  }

  get rest(): boolean {
    return this.at === this.to && this.v === 0;
  }

  // Run on by seconds of the page. Whether it moved.
  step(dt: number): boolean {
    if (this.rest) return false;
    const w = (2 * Math.PI) / this.response;
    // In steps of a 120th: a long frame must not throw it past its place.
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += (-w * w * (this.at - this.to) - 2 * w * this.v) * h;
      this.at += this.v * h;
    }
    if (Math.abs(this.at - this.to) < NEAR && Math.abs(this.v) < SLOW) {
      this.at = this.to;
      this.v = 0;
    }
    return true;
  }
}

export function spring(at: number, response = RESPONSE): Sprung {
  return new Sprung(at, response);
}
