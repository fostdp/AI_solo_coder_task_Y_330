const { AncientTextileMachinery, TwistAnalyzer, DEFAULT_PARAMS } = require("./ancient-textile-machinery");

function calculate(params) {
  const machine = new AncientTextileMachinery({
    wheelRadius: params.wheelRadius,
    transmissionRatio: params.transmissionRatio,
    efficiency: params.efficiency,
  });
  machine.setWaterFlow(params.waterFlow);
  machine.setSpindleCount(params.spindleCount);
  return machine.calculate();
}

function calculateProduction(result, elapsedSeconds) {
  const productionPerMinute = result.productionRate;
  const totalProduction = productionPerMinute * (elapsedSeconds / 60);
  return Math.round(totalProduction * 100) / 100;
}

function analyzeDistribution(dataArray, metricName) {
  if (!dataArray || dataArray.length === 0) {
    return { min: 0, max: 0, avg: 0, std: 0, variance: 0, range: 0, cv: 0 };
  }

  var sum = 0;
  var min = Infinity;
  var max = -Infinity;
  for (var i = 0; i < dataArray.length; i++) {
    var v = dataArray[i];
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  var avg = sum / dataArray.length;

  var varianceSum = 0;
  for (var j = 0; j < dataArray.length; j++) {
    var diff = dataArray[j] - avg;
    varianceSum += diff * diff;
  }
  var variance = varianceSum / dataArray.length;
  var std = Math.sqrt(variance);
  var range = max - min;
  var cv = avg > 0 ? std / avg : 0;

  var sorted = dataArray.slice().sort(function (a, b) { return a - b; });
  var median = sorted.length % 2 === 0
    ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : sorted[Math.floor(sorted.length / 2)];

  return {
    metricName: metricName,
    min: Math.round(min * 100) / 100,
    max: Math.round(max * 100) / 100,
    mean: Math.round(avg * 100) / 100,
    median: Math.round(median * 100) / 100,
    std: Math.round(std * 100) / 100,
    variance: Math.round(variance * 1000) / 1000,
    range: Math.round(range * 100) / 100,
    cv: Math.round(cv * 1000) / 1000,
  };
}

module.exports = {
  calculate,
  calculateProduction,
  analyzeDistribution,
  AncientTextileMachinery,
  TwistAnalyzer,
  DEFAULT_PARAMS,
};
