export class Counter {
  constructor({
    sensitivity = 0.03,   // body height la evlo % mela ponna jump
    minGapMs = 150,       // rendu jump-ku naduvula minimum gap
    alpha = 0.4,          // smoothing (0 to 1, kammi = adhigam smooth)
    calibrationMs = 2000,
  } = {}) {
    this.sensitivity = sensitivity;
    this.minGapMs = minGapMs;
    this.alpha = alpha;
    this.calibrationMs = calibrationMs;
    this.reset();
  }

  reset() {
    this.count = 0;
    this.state = "calibrating"; // calibrating -> down <-> up
    this.calibStart = null;
    this.calibY = [];
    this.calibH = [];
    this.baseline = null;
    this.bodyH = null;
    this.smoothY = null;
    this.lastCountTime = 0;
    this.displacement = 0;
  }

  update(hipY, bodyH, now) {
    // 1) Smoothing (exponential moving average)
    if (this.smoothY === null) this.smoothY = hipY;
    this.smoothY = this.alpha * hipY + (1 - this.alpha) * this.smoothY;

    // 2) Calibration
    if (this.state === "calibrating") {
      if (this.calibStart === null) this.calibStart = now;
      this.calibY.push(this.smoothY);
      this.calibH.push(bodyH);

      if (now - this.calibStart >= this.calibrationMs) {
        const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
        this.baseline = avg(this.calibY);
        this.bodyH = avg(this.calibH);
        this.state = "down";
      }
      return { counted: false, state: this.state, count: this.count };
    }

    // 3) Displacement (mela ponna positive)
    this.displacement = this.baseline - this.smoothY;
    const upT = this.sensitivity * this.bodyH;
    const downT = upT * 0.5;

    let counted = false;

    if (this.state === "down") {
      // baseline-a romba slow-a adjust pannrom (drift aagaama irukka)
      this.baseline += 0.01 * (this.smoothY - this.baseline);

      if (this.displacement > upT) {
        this.state = "up";
      }
    } else if (this.state === "up") {
      if (this.displacement < downT) {
        if (now - this.lastCountTime >= this.minGapMs) {
          this.count++;
          this.lastCountTime = now;
          counted = true;
        }
        this.state = "down";
      }
    }

    return { counted, state: this.state, count: this.count };
  }
}