const WATER_DENSITY = 1000;
const GRAVITY = 9.81;
const CIRCUMFERENCE_FACTOR = 2 * Math.PI;

const DEFAULT_PARAMS = {
  wheelRadius: 2.0,
  transmissionRatio: 3.5,
  efficiency: 0.4,
  slippageCoefficient: 0.012,
  spindleFrictionBase: 0.03,
  windingCoefficient: 0.0008,
  powerConversionFactor: 0.3,
};

function seededRandom(seed) {
  var x = Math.sin(seed * 9301 + 49297) * 49297;
  return x - Math.floor(x);
}

function generateSpindleFriction(spindleIndex, baseVariation) {
  var base = 1.0 + (seededRandom(spindleIndex + 1) - 0.5) * 2 * baseVariation;
  return Math.max(0.9, Math.min(1.1, base));
}

class WaterWheel {
  constructor(radius) {
    this.radius = radius;
    this.circumference = CIRCUMFERENCE_FACTOR * radius;
    this.angle = 0;
  }

  setRadius(r) {
    this.radius = r;
    this.circumference = CIRCUMFERENCE_FACTOR * r;
  }

  calculateRpm(waterFlow, efficiency) {
    return (waterFlow / this.circumference) * 60 * efficiency;
  }

  calculatePower(waterFlow) {
    return 0.5 * WATER_DENSITY * waterFlow * 1.0 * waterFlow * waterFlow * 0.3;
  }

  update(dt, rpm) {
    var rps = rpm / 60;
    this.angle += rps * Math.PI * 2 * dt;
    return this.angle;
  }
}

class TransmissionSystem {
  constructor(ratio, efficiency, slippageCoeff) {
    this.ratio = ratio;
    this.efficiency = efficiency;
    this.slippageCoefficient = slippageCoeff;
  }

  setParams(ratio, efficiency, slippageCoeff) {
    this.ratio = ratio;
    this.efficiency = efficiency;
    this.slippageCoefficient = slippageCoeff;
  }

  calculateSlippage(spindleCount) {
    return this.slippageCoefficient * spindleCount;
  }

  calculateEffectiveRatio(spindleCount) {
    var slip = this.calculateSlippage(spindleCount);
    return this.ratio * (1 - slip);
  }

  calculateOutputRpm(inputRpm, spindleCount) {
    var effectiveRatio = this.calculateEffectiveRatio(spindleCount);
    return inputRpm * effectiveRatio;
  }

  calculateNominalRpm(inputRpm) {
    return inputRpm * this.ratio;
  }
}

class Spindle {
  constructor(index, frictionVariation) {
    this.index = index;
    this.frictionFactor = generateSpindleFriction(index, frictionVariation);
    this.angle = 0;
    this.yarnLength = 0;
    this.twistAccumulator = 0;
    this.phase = Math.random() * Math.PI * 2;
  }

  reset() {
    this.angle = 0;
    this.yarnLength = 0;
    this.twistAccumulator = 0;
  }

  calculateIndividualRpm(baseRpm) {
    return baseRpm * this.frictionFactor;
  }

  calculateWindingSpeed(individualRpm, windingCoeff, efficiency) {
    var windingSpeedMs = individualRpm * windingCoeff * (1 + efficiency * 0.5);
    return windingSpeedMs * 60;
  }

  calculateTwist(individualRpm, windingSpeedMPerMin) {
    return windingSpeedMPerMin > 0 ? individualRpm / windingSpeedMPerMin : 0;
  }

  update(dt, baseRpm, windingCoeff, efficiency, running) {
    if (!running) return { rpm: 0, twist: 0, windingSpeed: 0, production: 0 };

    var individualRpm = this.calculateIndividualRpm(baseRpm);
    var windingSpeedMPerMin = this.calculateWindingSpeed(individualRpm, windingCoeff, efficiency);
    var twistPerMeter = this.calculateTwist(individualRpm, windingSpeedMPerMin);

    var rps = individualRpm / 60;
    this.angle += rps * Math.PI * 2 * dt;

    var productionPerSec = windingSpeedMPerMin / 60;
    this.yarnLength = Math.min(this.yarnLength + productionPerSec * dt * 20, 40);
    this.twistAccumulator += twistPerMeter * productionPerSec * dt;

    return {
      rpm: Math.round(individualRpm * 100) / 100,
      twistPerMeter: Math.round(twistPerMeter * 10) / 10,
      windingSpeed: Math.round(windingSpeedMPerMin * 100) / 100,
      productionRate: Math.round(windingSpeedMPerMin * 100) / 100,
    };
  }
}

class SpindleBank {
  constructor(count, frictionVariation) {
    this.count = count;
    this.spindles = [];
    this.frictionVariation = frictionVariation;
    this._createSpindles();
  }

  _createSpindles() {
    this.spindles = [];
    for (var i = 0; i < this.count; i++) {
      this.spindles.push(new Spindle(i, this.frictionVariation));
    }
  }

  setCount(count) {
    if (count === this.count) return;
    this.count = count;
    this._createSpindles();
  }

  setFrictionVariation(variation) {
    this.frictionVariation = variation;
    for (var i = 0; i < this.spindles.length; i++) {
      this.spindles[i].frictionFactor = generateSpindleFriction(i, variation);
    }
  }

  reset() {
    for (var i = 0; i < this.spindles.length; i++) {
      this.spindles[i].reset();
    }
  }

  update(dt, baseRpm, windingCoeff, efficiency, running) {
    var results = [];
    for (var i = 0; i < this.spindles.length; i++) {
      var res = this.spindles[i].update(dt, baseRpm, windingCoeff, efficiency, running);
      results.push({
        index: i,
        frictionFactor: Math.round(this.spindles[i].frictionFactor * 1000) / 1000,
        angle: this.spindles[i].angle,
        yarnLength: this.spindles[i].yarnLength,
        phase: this.spindles[i].phase,
        ...res,
      });
    }
    return results;
  }

  getFrictionFactors() {
    return this.spindles.map(function (s) { return s.frictionFactor; });
  }

  getSpindleState(index) {
    if (index < 0 || index >= this.spindles.length) return null;
    var s = this.spindles[index];
    return {
      angle: s.angle,
      yarnLength: s.yarnLength,
      frictionFactor: s.frictionFactor,
      phase: s.phase,
    };
  }
}

class TwistAnalyzer {
  static calculateStatistics(perSpindleData) {
    if (perSpindleData.length === 0) {
      return { min: 0, max: 0, avg: 0, std: 0, variance: 0, range: 0, cv: 0 };
    }

    var sum = 0;
    var min = Infinity;
    var max = -Infinity;
    for (var i = 0; i < perSpindleData.length; i++) {
      var t = perSpindleData[i].twistPerMeter;
      sum += t;
      if (t < min) min = t;
      if (t > max) max = t;
    }
    var avg = sum / perSpindleData.length;

    var varianceSum = 0;
    for (var j = 0; j < perSpindleData.length; j++) {
      var diff = perSpindleData[j].twistPerMeter - avg;
      varianceSum += diff * diff;
    }
    var variance = varianceSum / perSpindleData.length;
    var std = Math.sqrt(variance);
    var range = max - min;
    var cv = avg > 0 ? std / avg : 0;

    return {
      min: Math.round(min * 10) / 10,
      max: Math.round(max * 10) / 10,
      avg: Math.round(avg * 10) / 10,
      std: Math.round(std * 100) / 100,
      variance: Math.round(variance * 100) / 100,
      range: Math.round(range * 10) / 10,
      cv: Math.round(cv * 1000) / 1000,
    };
  }

  static classifyQuality(std, avg) {
    var cv = avg > 0 ? std / avg : 0;
    if (cv < 0.01) return { grade: "A", label: "优", color: "#66bb6a", threshold: "<1%" };
    if (cv < 0.02) return { grade: "B", label: "良", color: "#4fc3f7", threshold: "<2%" };
    if (cv < 0.03) return { grade: "C", label: "中", color: "#f0c040", threshold: "<3%" };
    return { grade: "D", label: "差", color: "#ff6040", threshold: ">=3%" };
  }
}

class AncientTextileMachinery {
  constructor(customParams) {
    var params = Object.assign({}, DEFAULT_PARAMS, customParams || {});

    this.params = params;
    this.waterWheel = new WaterWheel(params.wheelRadius);
    this.transmission = new TransmissionSystem(params.transmissionRatio, params.efficiency, params.slippageCoefficient);
    this.spindleBank = new SpindleBank(8, params.spindleFrictionBase);

    this.waterFlow = 1.0;
    this.elapsed = 0;
    this.totalProduction = 0;
    this.running = false;

    this.lastResult = null;
    this.perSpindleState = [];
  }

  setParams(customParams) {
    Object.assign(this.params, customParams);

    if (customParams.wheelRadius !== undefined) {
      this.waterWheel.setRadius(customParams.wheelRadius);
    }
    if (customParams.transmissionRatio !== undefined ||
        customParams.efficiency !== undefined ||
        customParams.slippageCoefficient !== undefined) {
      this.transmission.setParams(
        customParams.transmissionRatio !== undefined ? customParams.transmissionRatio : this.params.transmissionRatio,
        customParams.efficiency !== undefined ? customParams.efficiency : this.params.efficiency,
        customParams.slippageCoefficient !== undefined ? customParams.slippageCoefficient : this.params.slippageCoefficient
      );
    }
    if (customParams.spindleFrictionBase !== undefined) {
      this.spindleBank.setFrictionVariation(customParams.spindleFrictionBase);
    }
  }

  setWaterFlow(flow) {
    this.waterFlow = Math.max(0.1, Math.min(flow, 3.0));
  }

  setSpindleCount(count) {
    this.spindleBank.setCount(Math.max(1, Math.min(Math.round(count), 32)));
  }

  start() {
    this.running = true;
  }

  pause() {
    this.running = false;
  }

  reset() {
    this.running = false;
    this.elapsed = 0;
    this.totalProduction = 0;
    this.waterWheel.angle = 0;
    this.spindleBank.reset();
    this.lastResult = null;
    this.perSpindleState = [];
  }

  calculate() {
    var waterFlow = this.waterFlow;
    var spindleCount = this.spindleBank.count;

    var wheelRpm = this.waterWheel.calculateRpm(waterFlow, this.params.efficiency);
    var nominalSpindleRpm = this.transmission.calculateNominalRpm(wheelRpm);
    var slippageRatio = this.transmission.calculateSlippage(spindleCount);
    var effectiveSpindleRpm = this.transmission.calculateOutputRpm(wheelRpm, spindleCount);

    var powerWater = this.waterWheel.calculatePower(waterFlow);
    var powerOutput = powerWater * this.params.efficiency;

    var perSpindleData = [];
    for (var i = 0; i < spindleCount; i++) {
      var frictionFactor = this.spindleBank.spindles[i].frictionFactor;
      var individualRpm = this.spindleBank.spindles[i].calculateIndividualRpm(effectiveSpindleRpm);
      var windingSpeedMPerMin = this.spindleBank.spindles[i].calculateWindingSpeed(
        individualRpm, this.params.windingCoefficient, this.params.efficiency
      );
      var twistPerMeter = this.spindleBank.spindles[i].calculateTwist(individualRpm, windingSpeedMPerMin);

      perSpindleData.push({
        index: i,
        frictionFactor: Math.round(frictionFactor * 1000) / 1000,
        rpm: Math.round(individualRpm * 100) / 100,
        twistPerMeter: Math.round(twistPerMeter * 10) / 10,
        windingSpeed: Math.round(windingSpeedMPerMin * 100) / 100,
        productionRate: Math.round(windingSpeedMPerMin * 100) / 100,
      });
    }

    var totalProductionRate = perSpindleData.reduce(function (sum, s) { return sum + s.productionRate; }, 0);
    var perSpindleProduction = perSpindleData.length > 0 ? totalProductionRate / perSpindleData.length : 0;
    var twistStats = TwistAnalyzer.calculateStatistics(perSpindleData);
    var quality = TwistAnalyzer.classifyQuality(twistStats.std, twistStats.avg);

    var avgWindingSpeed = (effectiveSpindleRpm * this.params.windingCoefficient * (1 + this.params.efficiency * 0.5)) * 60;

    var result = {
      waterFlow: waterFlow,
      spindleCount: spindleCount,
      wheelRadius: this.params.wheelRadius,
      transmissionRatio: this.params.transmissionRatio,
      efficiency: this.params.efficiency,
      wheelRpm: Math.round(wheelRpm * 100) / 100,
      spindleRpm: Math.round(effectiveSpindleRpm * 100) / 100,
      nominalSpindleRpm: Math.round(nominalSpindleRpm * 100) / 100,
      slippageRatio: Math.round(slippageRatio * 1000) / 1000,
      twistPerMeter: twistStats.avg,
      windingSpeed: Math.round(avgWindingSpeed * 100) / 100,
      perSpindleProduction: Math.round(perSpindleProduction * 100) / 100,
      productionRate: Math.round(totalProductionRate * 100) / 100,
      twistMin: twistStats.min,
      twistMax: twistStats.max,
      twistAvg: twistStats.avg,
      twistStd: twistStats.std,
      twistVariance: twistStats.variance,
      twistRange: twistStats.range,
      twistCv: twistStats.cv,
      qualityGrade: quality.grade,
      qualityLabel: quality.label,
      qualityColor: quality.color,
      powerWater: Math.round(powerWater * 100) / 100,
      powerOutput: Math.round(powerOutput * 100) / 100,
      perSpindleData: perSpindleData,
      twistStats: twistStats,
      quality: quality,
    };

    this.lastResult = result;
    return result;
  }

  update(dt) {
    if (!this.lastResult) this.calculate();

    if (this.running) {
      this.elapsed += dt;

      this.waterWheel.update(dt, this.lastResult.wheelRpm);

      this.perSpindleState = this.spindleBank.update(
        dt,
        this.lastResult.spindleRpm,
        this.params.windingCoefficient,
        this.params.efficiency,
        this.running
      );

      this.totalProduction += (this.lastResult.productionRate / 60) * dt;
      this.calculate();
    }

    return {
      elapsed: this.elapsed,
      totalProduction: Math.round(this.totalProduction * 100) / 100,
      wheelAngle: this.waterWheel.angle,
      running: this.running,
      perSpindleState: this.perSpindleState,
      result: this.lastResult,
    };
  }

  getSpindleCount() {
    return this.spindleBank.count;
  }

  getSpindleFrictionFactors() {
    return this.spindleBank.getFrictionFactors();
  }

  getSpindleState(index) {
    return this.spindleBank.getSpindleState(index);
  }

  getTwistDistribution() {
    if (!this.lastResult) return null;
    return {
      stats: this.lastResult.twistStats,
      quality: this.lastResult.quality,
      data: this.lastResult.perSpindleData.map(function (s) { return s.twistPerMeter; }),
    };
  }

  getProductionDistribution() {
    if (!this.lastResult) return null;
    return this.lastResult.perSpindleData.map(function (s) { return s.productionRate; });
  }

  toConfig() {
    return {
      params: Object.assign({}, this.params),
      waterFlow: this.waterFlow,
      spindleCount: this.getSpindleCount(),
    };
  }

  fromConfig(config) {
    if (config.params) this.setParams(config.params);
    if (config.waterFlow !== undefined) this.setWaterFlow(config.waterFlow);
    if (config.spindleCount !== undefined) this.setSpindleCount(config.spindleCount);
  }
}

module.exports = {
  AncientTextileMachinery,
  WaterWheel,
  TransmissionSystem,
  Spindle,
  SpindleBank,
  TwistAnalyzer,
  DEFAULT_PARAMS,
  seededRandom,
  generateSpindleFriction,
};
