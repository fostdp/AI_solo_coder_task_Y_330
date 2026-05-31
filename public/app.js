(function () {
  "use strict";

  var canvas = document.getElementById("mainCanvas");
  var ctx = canvas.getContext("2d");

  var W = canvas.width;
  var H = canvas.height;

  var SLIPPAGE_COEFFICIENT = 0.012;
  var SPINDLE_FRICTION_BASE = 0.03;

  function seededRandom(seed) {
    var x = Math.sin(seed * 9301 + 49297) * 49297;
    return x - Math.floor(x);
  }

  function generateSpindleFriction(spindleIndex) {
    var base = 1.0 + (seededRandom(spindleIndex + 1) - 0.5) * 2 * SPINDLE_FRICTION_BASE;
    return Math.max(0.9, Math.min(1.1, base));
  }

  var state = {
    waterFlow: 1.0,
    spindleCount: 8,
    wheelRadius: 2.0,
    transmissionRatio: 3.5,
    efficiency: 0.4,
    running: false,
    wheelAngle: 0,
    spindleAngle: 0,
    elapsed: 0,
    totalProduction: 0,
    physicsResult: null,
    waterParticles: [],
    yarnThreads: [],
    spindleFrictions: [],
    productionHistory: [],
    twistHistory: [],
    historyMaxLen: 200,
    selectedMaterial: "hemp",
    materialBonus: 1.0,
  };

  var MATERIALS = {
    hemp: { name: "麻", color: "#c8b878", twistFactor: 1.0, productionFactor: 1.0 },
    silk: { name: "丝", color: "#f0e0c0", twistFactor: 1.3, productionFactor: 0.7 },
    cotton: { name: "棉", color: "#e8e0d8", twistFactor: 0.9, productionFactor: 1.2 },
    wool: { name: "毛", color: "#d0c0a0", twistFactor: 0.8, productionFactor: 0.9 },
  };

  var lastTime = 0;
  var animId = null;

  var WATER_WHEEL_CX = 150;
  var WATER_WHEEL_CY = 280;
  var WATER_WHEEL_R = 100;
  var PADDLE_COUNT = 12;

  var FRAME_LEFT = 300;
  var FRAME_TOP = 60;
  var FRAME_WIDTH = 560;
  var FRAME_HEIGHT = 440;

  var MAIN_SHAFT_X = 390;
  var MAIN_SHAFT_Y = 180;
  var MAIN_SHAFT_R = 35;

  var SPINDLE_AREA_X = 470;
  var SPINDLE_AREA_Y = 100;
  var SPINDLE_SPACING_X = 55;
  var SPINDLE_SPACING_Y = 130;
  var SPINDLE_MAX_COLS = 4;

  var CHART_X = 340;
  var CHART_Y = 430;
  var CHART_W = 520;
  var CHART_H = 150;

  function initWaterParticles() {
    state.waterParticles = [];
    for (var i = 0; i < 80; i++) {
      state.waterParticles.push({
        x: Math.random() * 260,
        y: WATER_WHEEL_CY + 50 + Math.random() * 100,
        vx: 0.8 + Math.random() * 2.0,
        vy: (Math.random() - 0.5) * 0.6,
        size: 1 + Math.random() * 3,
        alpha: 0.2 + Math.random() * 0.5,
        life: Math.random(),
      });
    }
  }

  function initYarnThreads() {
    state.yarnThreads = [];
    state.spindleFrictions = [];
    var count = state.spindleCount;
    for (var i = 0; i < count; i++) {
      state.yarnThreads.push({
        length: 0,
        phase: Math.random() * Math.PI * 2,
        bobbinSize: 0,
      });
      state.spindleFrictions.push(generateSpindleFriction(i));
    }
  }

  initWaterParticles();
  initYarnThreads();

  function calculatePhysics() {
    var wf = state.waterFlow;
    var sc = state.spindleCount;
    var wr = state.wheelRadius;
    var tr = state.transmissionRatio;
    var eff = state.efficiency;
    var mat = MATERIALS[state.selectedMaterial] || MATERIALS.hemp;

    var wheelCirc = 2 * Math.PI * wr;
    var wheelRpm = (wf / wheelCirc) * 60 * eff;

    var nominalSpindleRpm = wheelRpm * tr;

    var slippageRatio = SLIPPAGE_COEFFICIENT * sc;
    var effectiveTransmission = tr * (1 - slippageRatio);
    var effectiveSpindleRpm = wheelRpm * effectiveTransmission;

    var perSpindleData = [];
    for (var i = 0; i < sc; i++) {
      var frictionFactor = state.spindleFrictions[i] || 1.0;
      var individualRpm = effectiveSpindleRpm * frictionFactor;
      var windingSpeedMs = individualRpm * 0.0008 * (1 + eff * 0.5) * mat.productionFactor;
      var windingSpeedMMin = windingSpeedMs * 60;
      var individualTwist = windingSpeedMMin > 0 ? (individualRpm / windingSpeedMMin) * mat.twistFactor : 0;
      var individualProduction = windingSpeedMMin;

      perSpindleData.push({
        index: i,
        frictionFactor: Math.round(frictionFactor * 1000) / 1000,
        rpm: Math.round(individualRpm * 100) / 100,
        twistPerMeter: Math.round(individualTwist * 10) / 10,
        windingSpeed: Math.round(windingSpeedMMin * 100) / 100,
        productionRate: Math.round(individualProduction * 100) / 100,
      });
    }

    var totalProductionRate = 0;
    var twistSum = 0;
    var twistMin = Infinity;
    var twistMax = -Infinity;
    for (var j = 0; j < perSpindleData.length; j++) {
      var sd = perSpindleData[j];
      totalProductionRate += sd.productionRate;
      twistSum += sd.twistPerMeter;
      if (sd.twistPerMeter < twistMin) twistMin = sd.twistPerMeter;
      if (sd.twistPerMeter > twistMax) twistMax = sd.twistPerMeter;
    }
    var twistAvg = twistSum / perSpindleData.length;
    var twistVariance = 0;
    for (var k = 0; k < perSpindleData.length; k++) {
      var diff = perSpindleData[k].twistPerMeter - twistAvg;
      twistVariance += diff * diff;
    }
    var twistStd = Math.sqrt(twistVariance / perSpindleData.length);

    var avgWindingSpeed = (effectiveSpindleRpm * 0.0008 * (1 + eff * 0.5) * mat.productionFactor) * 60;
    var avgTwistPerMeter = avgWindingSpeed > 0 ? (effectiveSpindleRpm / avgWindingSpeed) * mat.twistFactor : 0;
    var perSpindleProduction = avgWindingSpeed;

    var powerWater = 0.5 * 1000 * wf * 1.0 * wf * wf * 0.3;
    var powerOutput = powerWater * eff;

    state.physicsResult = {
      wheelRpm: Math.round(wheelRpm * 100) / 100,
      spindleRpm: Math.round(effectiveSpindleRpm * 100) / 100,
      nominalSpindleRpm: Math.round(nominalSpindleRpm * 100) / 100,
      slippageRatio: Math.round(slippageRatio * 1000) / 1000,
      twistPerMeter: Math.round(avgTwistPerMeter * 10) / 10,
      windingSpeed: Math.round(avgWindingSpeed * 100) / 100,
      perSpindleProduction: Math.round(perSpindleProduction * 100) / 100,
      productionRate: Math.round(totalProductionRate * 100) / 100,
      twistMin: Math.round(twistMin * 10) / 10,
      twistMax: Math.round(twistMax * 10) / 10,
      twistAvg: Math.round(twistAvg * 10) / 10,
      twistStd: Math.round(twistStd * 100) / 100,
      powerWater: Math.round(powerWater * 100) / 100,
      powerOutput: Math.round(powerOutput * 100) / 100,
      perSpindleData: perSpindleData,
      materialName: mat.name,
    };
  }

  function drawBackground() {
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#0a1520");
    grad.addColorStop(0.4, "#0f2030");
    grad.addColorStop(1, "#081018");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(20, 35, 50, 0.6)";
    ctx.fillRect(0, WATER_WHEEL_CY + WATER_WHEEL_R + 20, W, H - WATER_WHEEL_CY - WATER_WHEEL_R - 20);

    ctx.fillStyle = "rgba(12, 25, 38, 0.9)";
    ctx.fillRect(FRAME_LEFT - 10, FRAME_TOP - 10, FRAME_WIDTH + 20, FRAME_HEIGHT + 20);
    ctx.strokeStyle = "#2a3a4e";
    ctx.lineWidth = 2;
    ctx.strokeRect(FRAME_LEFT - 10, FRAME_TOP - 10, FRAME_WIDTH + 20, FRAME_HEIGHT + 20);
  }

  function drawWaterChannel() {
    var channelTop = WATER_WHEEL_CY + WATER_WHEEL_R - 30;
    var channelBot = WATER_WHEEL_CY + WATER_WHEEL_R + 80;

    ctx.save();

    var waterGrad = ctx.createLinearGradient(0, channelTop, 0, channelBot);
    waterGrad.addColorStop(0, "rgba(20, 80, 140, 0.5)");
    waterGrad.addColorStop(0.3, "rgba(30, 100, 170, 0.4)");
    waterGrad.addColorStop(1, "rgba(10, 40, 80, 0.3)");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, channelTop, 280, channelBot - channelTop);

    ctx.strokeStyle = "#4a3020";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, channelTop);
    ctx.lineTo(280, channelTop);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, channelBot);
    ctx.lineTo(280, channelBot);
    ctx.stroke();

    ctx.fillStyle = "#3a2818";
    ctx.fillRect(0, channelBot, 280, 8);

    ctx.restore();
  }

  function drawWater() {
    var channelTop = WATER_WHEEL_CY + WATER_WHEEL_R - 30;
    var channelBot = WATER_WHEEL_CY + WATER_WHEEL_R + 80;
    var flowSpeed = state.waterFlow;

    ctx.save();

    var particles = state.waterParticles;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (state.running) {
        p.x += p.vx * flowSpeed;
        p.y += p.vy + Math.sin(p.x * 0.04 + state.elapsed * 2) * 0.4;
        p.life += 0.005 * flowSpeed;
        if (p.x > 280 || p.life > 1) {
          p.x = -5;
          p.y = channelTop + 15 + Math.random() * (channelBot - channelTop - 30);
          p.life = 0;
        }
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(80, 180, 255, " + (p.alpha * (1 - p.life * 0.5)) + ")";
      ctx.fill();
    }

    if (state.running && flowSpeed > 0.3) {
      var splashCount = Math.floor(flowSpeed * 3);
      for (var j = 0; j < splashCount; j++) {
        var sx = WATER_WHEEL_CX + (Math.random() - 0.5) * 60;
        var sy = channelTop + Math.random() * 15;
        var sr = 1 + Math.random() * 3;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(150, 220, 255, " + (0.2 + Math.random() * 0.4) + ")";
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawWaterWheel() {
    var cx = WATER_WHEEL_CX;
    var cy = WATER_WHEEL_CY;
    var r = WATER_WHEEL_R;
    var angle = state.wheelAngle;

    ctx.save();
    ctx.translate(cx, cy);

    ctx.beginPath();
    ctx.arc(0, 0, r + 12, 0, Math.PI * 2);
    ctx.strokeStyle = "#4a3018";
    ctx.lineWidth = 14;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
    ctx.strokeStyle = "#6a4828";
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = "#8b6914";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fillStyle = "#7a5a20";
    ctx.fill();
    ctx.strokeStyle = "#5a3a10";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#4a3018";
    ctx.fill();

    ctx.rotate(angle);

    for (var i = 0; i < PADDLE_COUNT; i++) {
      var a = (i / PADDLE_COUNT) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);

      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(r - 8, -5);
      ctx.lineTo(r - 8, 5);
      ctx.lineTo(0, 10);
      ctx.closePath();
      var spokeGrad = ctx.createLinearGradient(0, 0, r, 0);
      spokeGrad.addColorStop(0, "#8a6820");
      spokeGrad.addColorStop(1, "#a07828");
      ctx.fillStyle = spokeGrad;
      ctx.fill();
      ctx.strokeStyle = "#5a3a10";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(r - 8, 0);
      ctx.lineTo(r + 25, 0);
      ctx.strokeStyle = "#6a4820";
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(r + 12, -16);
      ctx.lineTo(r + 12, 0);
      ctx.lineTo(r + 25, 0);
      ctx.lineTo(r + 25, -16);
      ctx.lineTo(r + 12, -16);
      ctx.closePath();
      var paddleGrad = ctx.createLinearGradient(r + 12, -16, r + 25, 0);
      paddleGrad.addColorStop(0, "#7a5818");
      paddleGrad.addColorStop(1, "#9a7828");
      ctx.fillStyle = paddleGrad;
      ctx.fill();
      ctx.strokeStyle = "#5a3a10";
      ctx.lineWidth = 1;
      ctx.stroke();

      var waterLevel = Math.sin(a + angle * 2) * 0.5 + 0.5;
      if (state.running) {
        ctx.fillStyle = "rgba(80, 160, 220, " + (0.15 + waterLevel * 0.2) + ")";
        ctx.fillRect(r + 13, -15, 11, 14 * waterLevel);
      }

      ctx.restore();
    }

    for (var j = 0; j < 4; j++) {
      var a2 = (j / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a2) * 24, Math.sin(a2) * 24);
      ctx.lineTo(Math.cos(a2) * (r - 12), Math.sin(a2) * (r - 12));
      ctx.strokeStyle = "#6a4820";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawWoodenFrame() {
    ctx.save();

    ctx.strokeStyle = "#5a3818";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(FRAME_LEFT, FRAME_TOP + 40);
    ctx.lineTo(FRAME_LEFT + FRAME_WIDTH, FRAME_TOP + 40);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(FRAME_LEFT, FRAME_TOP + FRAME_HEIGHT - 60);
    ctx.lineTo(FRAME_LEFT + FRAME_WIDTH, FRAME_TOP + FRAME_HEIGHT - 60);
    ctx.stroke();

    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(FRAME_LEFT, FRAME_TOP + 30);
    ctx.lineTo(FRAME_LEFT, FRAME_TOP + FRAME_HEIGHT - 50);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(FRAME_LEFT + FRAME_WIDTH, FRAME_TOP + 30);
    ctx.lineTo(FRAME_LEFT + FRAME_WIDTH, FRAME_TOP + FRAME_HEIGHT - 50);
    ctx.stroke();

    ctx.fillStyle = "#4a2810";
    ctx.fillRect(FRAME_LEFT - 5, FRAME_TOP + FRAME_HEIGHT - 65, FRAME_WIDTH + 10, 12);

    ctx.strokeStyle = "#6a4828";
    ctx.lineWidth = 1;
    var grainY = FRAME_TOP + 50;
    while (grainY < FRAME_TOP + FRAME_HEIGHT - 65) {
      ctx.globalAlpha = 0.15;
      ctx.beginPath();
      ctx.moveTo(FRAME_LEFT + 5, grainY);
      ctx.lineTo(FRAME_LEFT + FRAME_WIDTH - 5, grainY);
      ctx.stroke();
      grainY += 15 + Math.random() * 10;
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  function drawTransmission() {
    var wheelCx = WATER_WHEEL_CX;
    var wheelCy = WATER_WHEEL_CY;
    var mainShaftX = MAIN_SHAFT_X;
    var mainShaftY = MAIN_SHAFT_Y;
    var mainShaftR = MAIN_SHAFT_R;

    ctx.save();

    ctx.strokeStyle = "#5a3818";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(wheelCx + 30, wheelCy - 20);
    ctx.quadraticCurveTo(wheelCx + 80, wheelCy - 70, mainShaftX - 10, mainShaftY);
    ctx.stroke();

    ctx.strokeStyle = "#7a5820";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(wheelCx + 30, wheelCy - 20);
    ctx.quadraticCurveTo(wheelCx + 80, wheelCy - 70, mainShaftX - 10, mainShaftY);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(mainShaftX, mainShaftY, mainShaftR + 6, 0, Math.PI * 2);
    ctx.strokeStyle = "#4a2810";
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(mainShaftX, mainShaftY, mainShaftR, 0, Math.PI * 2);
    var gearGrad = ctx.createRadialGradient(mainShaftX, mainShaftY, 5, mainShaftX, mainShaftY, mainShaftR);
    gearGrad.addColorStop(0, "#8a6820");
    gearGrad.addColorStop(1, "#6a4818");
    ctx.fillStyle = gearGrad;
    ctx.fill();
    ctx.strokeStyle = "#9a7828";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (state.running) {
      var gearAngle = state.wheelAngle * 1.5;
      for (var i = 0; i < 12; i++) {
        var a = (i / 12) * Math.PI * 2 + gearAngle;
        var ix = mainShaftX + Math.cos(a) * (mainShaftR - 8);
        var iy = mainShaftY + Math.sin(a) * (mainShaftR - 8);
        ctx.beginPath();
        ctx.arc(ix, iy, 3, 0, Math.PI * 2);
        ctx.fillStyle = "#c0a040";
        ctx.fill();
      }

      for (var g = 0; g < 8; g++) {
        var ga = (g / 8) * Math.PI * 2 + gearAngle * 0.5;
        var gx1 = mainShaftX + Math.cos(ga) * (mainShaftR + 2);
        var gy1 = mainShaftY + Math.sin(ga) * (mainShaftR + 2);
        var gx2 = mainShaftX + Math.cos(ga) * (mainShaftR + 10);
        var gy2 = mainShaftY + Math.sin(ga) * (mainShaftR + 10);
        ctx.beginPath();
        ctx.moveTo(gx1, gy1);
        ctx.lineTo(gx2, gy2);
        ctx.strokeStyle = "#8a6820";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    var slippage = state.physicsResult ? state.physicsResult.slippageRatio : 0;
    var beltColor = slippage > 0.15 ? "#e04030" : slippage > 0.08 ? "#e0a030" : "#c8a050";

    var beltPulse = state.running ? Math.sin(state.elapsed * 10) * (slippage > 0.05 ? 3 : 0) : 0;

    ctx.strokeStyle = beltColor;
    ctx.lineWidth = 4;
    if (state.running && slippage > 0.05) {
      ctx.setLineDash([8 + slippage * 30 + beltPulse, 4 + slippage * 15]);
    } else {
      ctx.setLineDash([]);
    }

    var beltStartX = mainShaftX + mainShaftR + 10;
    var spindleFrameX = SPINDLE_AREA_X - 60;
    var beltMidY = mainShaftY - 5;

    ctx.beginPath();
    ctx.moveTo(beltStartX, mainShaftY);
    ctx.lineTo(spindleFrameX, beltMidY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mainShaftX, mainShaftY + mainShaftR + 5);
    ctx.lineTo(mainShaftX, FRAME_TOP + FRAME_HEIGHT - 65);
    ctx.lineTo(spindleFrameX, FRAME_TOP + FRAME_HEIGHT - 65);
    ctx.lineTo(spindleFrameX, beltMidY + 8);
    ctx.strokeStyle = "#5a3818";
    ctx.lineWidth = 6;
    ctx.setLineDash([]);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mainShaftX, mainShaftY + mainShaftR + 5);
    ctx.lineTo(mainShaftX, FRAME_TOP + FRAME_HEIGHT - 65);
    ctx.lineTo(spindleFrameX, FRAME_TOP + FRAME_HEIGHT - 65);
    ctx.lineTo(spindleFrameX, beltMidY + 8);
    ctx.strokeStyle = "#8a6820";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (slippage > 0.05 && state.running) {
      ctx.fillStyle = slippage > 0.15 ? "#e04030" : "#e0a030";
      ctx.font = "bold 11px 'Microsoft YaHei'";
      ctx.textAlign = "left";
      ctx.fillText("打滑 " + (slippage * 100).toFixed(1) + "%", beltStartX + 10, mainShaftY - 15);
    }

    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(mainShaftX, mainShaftY, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#6a4818";
    ctx.fill();
    ctx.strokeStyle = "#4a2810";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#f0c040";
    ctx.font = "11px 'Microsoft YaHei'";
    ctx.textAlign = "center";
    ctx.fillText("大绳轮", mainShaftX + 5, mainShaftY - mainShaftR - 14);

    ctx.restore();
  }

  function getTwistColor(twist, avgTwist) {
    if (!avgTwist || avgTwist === 0) return "#4fc3f7";
    var deviation = Math.abs(twist - avgTwist) / avgTwist;
    if (deviation < 0.01) return "#4fc3f7";
    if (deviation < 0.02) return "#66bb6a";
    if (deviation < 0.03) return "#f0c040";
    return "#ff6040";
  }

  function drawSpindles() {
    var count = state.spindleCount;
    var startX = SPINDLE_AREA_X;
    var startY = SPINDLE_AREA_Y;
    var r = state.physicsResult;
    var mat = MATERIALS[state.selectedMaterial] || MATERIALS.hemp;

    ctx.save();

    ctx.fillStyle = "#d0b060";
    ctx.font = "bold 13px 'Microsoft YaHei'";
    ctx.textAlign = "center";
    var effectiveCols = Math.min(count, SPINDLE_MAX_COLS);
    ctx.fillText(count + "锭纺车 (" + mat.name + ")", startX + (effectiveCols * SPINDLE_SPACING_X) / 2, startY - 20);

    for (var i = 0; i < count; i++) {
      var col = i % SPINDLE_MAX_COLS;
      var row = Math.floor(i / SPINDLE_MAX_COLS);
      var sx = startX + col * SPINDLE_SPACING_X;
      var sy = startY + row * SPINDLE_SPACING_Y;

      var frictionFactor = state.spindleFrictions[i] || 1.0;
      var individualRpm = r ? r.spindleRpm * frictionFactor : 0;
      var individualTwist = r && r.perSpindleData && r.perSpindleData[i] ? r.perSpindleData[i].twistPerMeter : 0;
      var avgTwist = r ? r.twistAvg : 0;
      var twistColor = getTwistColor(individualTwist, avgTwist);

      ctx.strokeStyle = "#5a3818";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 5);
      ctx.lineTo(sx, sy + 55);
      ctx.stroke();

      ctx.strokeStyle = "#7a5820";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy + 55);
      ctx.lineTo(sx, sy + 75);
      ctx.stroke();

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(state.running ? state.spindleAngle * frictionFactor : 0);

      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(-7, 10);
      ctx.lineTo(0, 7);
      ctx.lineTo(7, 10);
      ctx.closePath();
      var spindleGrad = ctx.createLinearGradient(-7, -12, 7, 10);
      spindleGrad.addColorStop(0, "#b08030");
      spindleGrad.addColorStop(1, "#8a6020");
      ctx.fillStyle = spindleGrad;
      ctx.fill();
      ctx.strokeStyle = "#5a3810";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();

      if (state.running && state.yarnThreads[i]) {
        var yarnLen = Math.min(state.yarnThreads[i].length, 50);
        var phase = state.yarnThreads[i].phase;
        var bobbinSize = state.yarnThreads[i].bobbinSize || 0;

        ctx.beginPath();
        ctx.moveTo(sx, sy + 10);
        for (var y = 0; y < yarnLen; y += 2) {
          var wobble = Math.sin(y * 0.35 + phase + state.elapsed * 4) * (1.2 + (frictionFactor - 1) * 8);
          ctx.lineTo(sx + wobble, sy + 10 + y);
        }
        ctx.strokeStyle = mat.color + "a0";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (bobbinSize > 2) {
          var bobY = sy + 60 + bobbinSize * 0.3;
          var bobW = 6 + bobbinSize * 0.15;
          ctx.beginPath();
          ctx.ellipse(sx, bobY, bobW, 5 + bobbinSize * 0.05, 0, 0, Math.PI * 2);
          ctx.fillStyle = mat.color + "60";
          ctx.fill();
          ctx.strokeStyle = mat.color + "80";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      ctx.fillStyle = twistColor;
      ctx.font = "bold 9px 'Microsoft YaHei'";
      ctx.textAlign = "center";
      ctx.fillText("#" + (i + 1), sx, sy - 16);

      if (r && r.perSpindleData && r.perSpindleData[i]) {
        var sd = r.perSpindleData[i];
        ctx.fillStyle = twistColor;
        ctx.font = "8px 'Microsoft YaHei'";
        ctx.fillText(sd.twistPerMeter + "T", sx, sy - 7);
      }
    }

    ctx.restore();
  }

  function drawProductionCurve() {
    var prodHistory = state.productionHistory;
    var twistHistory = state.twistHistory;

    if (prodHistory.length < 2 && twistHistory.length < 2) return;

    var bx = CHART_X;
    var by = CHART_Y;
    var bw = CHART_W;
    var bh = CHART_H;
    var pad = { left: 45, right: 45, top: 22, bottom: 22 };

    ctx.save();

    ctx.fillStyle = "rgba(10, 20, 35, 0.92)";
    ctx.beginPath();
    ctx.moveTo(bx + 8, by);
    ctx.lineTo(bx + bw - 8, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + 8);
    ctx.lineTo(bx + bw, by + bh - 8);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - 8, by + bh);
    ctx.lineTo(bx + 8, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - 8);
    ctx.lineTo(bx, by + 8);
    ctx.quadraticCurveTo(bx, by, bx + 8, by);
    ctx.fill();

    ctx.strokeStyle = "#2a3a5e";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#f0c040";
    ctx.font = "bold 11px 'Microsoft YaHei'";
    ctx.textAlign = "left";
    ctx.fillText("产量 & 捻度实时曲线", bx + 12, by + 15);

    var chartX = bx + pad.left;
    var chartY = by + pad.top;
    var chartW = bw - pad.left - pad.right;
    var chartH = bh - pad.top - pad.bottom;

    ctx.strokeStyle = "rgba(42, 58, 94, 0.6)";
    ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var gy = chartY + (g / 4) * chartH;
      ctx.beginPath();
      ctx.moveTo(chartX, gy);
      ctx.lineTo(chartX + chartW, gy);
      ctx.stroke();
    }

    ctx.strokeStyle = "#2a3a5e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(chartX, chartY);
    ctx.lineTo(chartX, chartY + chartH);
    ctx.lineTo(chartX + chartW, chartY + chartH);
    ctx.stroke();

    if (prodHistory.length >= 2) {
      var maxProd = 0;
      for (var i = 0; i < prodHistory.length; i++) {
        if (prodHistory[i] > maxProd) maxProd = prodHistory[i];
      }
      maxProd = maxProd * 1.2 || 1;

      ctx.beginPath();
      for (var pi = 0; pi < prodHistory.length; pi++) {
        var px = chartX + (pi / (state.historyMaxLen - 1)) * chartW;
        var py = chartY + chartH - (prodHistory[pi] / maxProd) * chartH;
        if (pi === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = "#4fc3f7";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "rgba(79, 195, 247, 0.1)";
      ctx.lineTo(chartX + ((prodHistory.length - 1) / (state.historyMaxLen - 1)) * chartW, chartY + chartH);
      ctx.lineTo(chartX, chartY + chartH);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#4fc3f7";
      ctx.font = "9px 'Microsoft YaHei'";
      ctx.textAlign = "left";
      ctx.fillText("产量 " + (prodHistory[prodHistory.length - 1] || 0).toFixed(2) + " m/min", chartX + 5, chartY + 12);
    }

    if (twistHistory.length >= 2) {
      var maxTwist = 0;
      var minTwist = Infinity;
      for (var ti = 0; ti < twistHistory.length; ti++) {
        if (twistHistory[ti] > maxTwist) maxTwist = twistHistory[ti];
        if (twistHistory[ti] < minTwist) minTwist = twistHistory[ti];
      }
      var twistRange = maxTwist - minTwist;
      if (twistRange < 0.5) { minTwist -= 0.5; maxTwist += 0.5; twistRange = maxTwist - minTwist; }

      ctx.beginPath();
      for (var tii = 0; tii < twistHistory.length; tii++) {
        var tx = chartX + (tii / (state.historyMaxLen - 1)) * chartW;
        var ty = chartY + chartH - ((twistHistory[tii] - minTwist) / twistRange) * chartH;
        if (tii === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      }
      ctx.strokeStyle = "#66bb6a";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#66bb6a";
      ctx.font = "9px 'Microsoft YaHei'";
      ctx.textAlign = "right";
      ctx.fillText("捻度 " + (twistHistory[twistHistory.length - 1] || 0).toFixed(1) + " T/m", chartX + chartW - 5, chartY + 12);
    }

    ctx.restore();
  }

  function drawTwistDistribution() {
    if (!state.physicsResult || !state.physicsResult.perSpindleData) return;
    var data = state.physicsResult.perSpindleData;
    if (data.length === 0) return;

    var bx = 10;
    var by = 430;
    var bw = 320;
    var bh = 150;
    var padding = 28;

    ctx.save();

    ctx.fillStyle = "rgba(10, 20, 35, 0.92)";
    ctx.beginPath();
    ctx.moveTo(bx + 8, by);
    ctx.lineTo(bx + bw - 8, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + 8);
    ctx.lineTo(bx + bw, by + bh - 8);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - 8, by + bh);
    ctx.lineTo(bx + 8, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - 8);
    ctx.lineTo(bx, by + 8);
    ctx.quadraticCurveTo(bx, by, bx + 8, by);
    ctx.fill();

    ctx.strokeStyle = "#2a3a5e";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#f0c040";
    ctx.font = "bold 11px 'Microsoft YaHei'";
    ctx.textAlign = "left";
    ctx.fillText("锭子捻度分布", bx + 10, by + 16);

    var chartX = bx + padding;
    var chartY = by + 28;
    var chartW = bw - padding * 2;
    var chartH = bh - 55;

    var twistMin = Infinity;
    var twistMax = -Infinity;
    for (var m = 0; m < data.length; m++) {
      if (data[m].twistPerMeter < twistMin) twistMin = data[m].twistPerMeter;
      if (data[m].twistPerMeter > twistMax) twistMax = data[m].twistPerMeter;
    }
    var range = twistMax - twistMin;
    if (range < 0.5) {
      twistMin -= 0.5;
      twistMax += 0.5;
      range = twistMax - twistMin;
    }

    var barW = Math.max(4, Math.min(22, chartW / data.length - 2));
    var gap = (chartW - barW * data.length) / (data.length + 1);

    var avgLine = chartY + chartH - ((state.physicsResult.twistAvg - twistMin) / range) * chartH;

    ctx.strokeStyle = "rgba(240, 192, 64, 0.5)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(chartX, avgLine);
    ctx.lineTo(chartX + chartW, avgLine);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(240, 192, 64, 0.5)";
    ctx.font = "9px 'Microsoft YaHei'";
    ctx.textAlign = "right";
    ctx.fillText("均值", bx + bw - 8, avgLine - 3);

    for (var i = 0; i < data.length; i++) {
      var x = chartX + gap + i * (barW + gap);
      var barH = ((data[i].twistPerMeter - twistMin) / range) * chartH;
      var barY = chartY + chartH - barH;

      var deviation = Math.abs(data[i].twistPerMeter - state.physicsResult.twistAvg) / state.physicsResult.twistAvg;
      var color;
      if (deviation < 0.01) color = "#4fc3f7";
      else if (deviation < 0.02) color = "#66bb6a";
      else if (deviation < 0.03) color = "#f0c040";
      else color = "#ff6040";

      var barGrad = ctx.createLinearGradient(x, barY, x, barY + barH);
      barGrad.addColorStop(0, color);
      barGrad.addColorStop(1, color + "60");
      ctx.fillStyle = barGrad;
      ctx.fillRect(x, barY, barW, barH);
    }

    ctx.fillStyle = "#607090";
    ctx.font = "9px 'Microsoft YaHei'";
    ctx.textAlign = "left";
    ctx.fillText("σ=" + state.physicsResult.twistStd, chartX, by + bh - 5);
    ctx.textAlign = "right";
    ctx.fillText("min:" + state.physicsResult.twistMin + " max:" + state.physicsResult.twistMax, bx + bw - 8, by + bh - 5);

    ctx.restore();
  }

  function drawInfoOverlay() {
    if (!state.physicsResult) return;

    ctx.save();
    ctx.fillStyle = "rgba(10, 20, 35, 0.92)";
    var bx = 10;
    var by = 10;
    var bw = 280;
    var bh = 50;
    ctx.beginPath();
    ctx.moveTo(bx + 8, by);
    ctx.lineTo(bx + bw - 8, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + 8);
    ctx.lineTo(bx + bw, by + bh - 8);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - 8, by + bh);
    ctx.lineTo(bx + 8, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - 8);
    ctx.lineTo(bx, by + 8);
    ctx.quadraticCurveTo(bx, by, bx + 8, by);
    ctx.fill();

    ctx.strokeStyle = "#2a3a5e";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#f0c040";
    ctx.font = "bold 14px 'Microsoft YaHei'";
    ctx.textAlign = "left";
    ctx.fillText("水转大纺车模拟", bx + 12, by + 22);

    var r = state.physicsResult;
    ctx.fillStyle = "#708090";
    ctx.font = "10px 'Microsoft YaHei'";
    ctx.fillText("水轮 " + r.wheelRpm + "rpm | 锭速 " + r.spindleRpm + "rpm | 打滑 " + (r.slippageRatio * 100).toFixed(1) + "% | " + r.materialName, bx + 12, by + 40);

    ctx.restore();
  }

  function drawFlowArrow() {
    if (!state.running) return;
    ctx.save();
    var ax = 30;
    var ay = WATER_WHEEL_CY + WATER_WHEEL_R + 50;
    var flowLen = 30 + state.waterFlow * 25;

    ctx.strokeStyle = "rgba(100, 200, 255, 0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + flowLen, ay);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(ax + flowLen, ay);
    ctx.lineTo(ax + flowLen - 8, ay - 5);
    ctx.moveTo(ax + flowLen, ay);
    ctx.lineTo(ax + flowLen - 8, ay + 5);
    ctx.stroke();

    ctx.fillStyle = "rgba(100, 200, 255, 0.6)";
    ctx.font = "10px 'Microsoft YaHei'";
    ctx.textAlign = "center";
    ctx.fillText("水流 " + state.waterFlow.toFixed(1) + " m/s", ax + flowLen / 2, ay - 10);
    ctx.restore();
  }

  function update(dt) {
    if (!state.running) return;

    state.elapsed += dt;

    var wheelRps = (state.physicsResult ? state.physicsResult.wheelRpm : 0) / 60;
    var spindleRps = (state.physicsResult ? state.physicsResult.spindleRpm : 0) / 60;

    state.wheelAngle += wheelRps * Math.PI * 2 * dt;
    state.spindleAngle += spindleRps * Math.PI * 2 * dt * 0.01;

    if (state.physicsResult) {
      var totalRatePerSec = state.physicsResult.productionRate / 60;
      state.totalProduction += totalRatePerSec * dt;

      for (var i = 0; i < state.yarnThreads.length; i++) {
        var friction = state.spindleFrictions[i] || 1.0;
        var perSpindleSpeed = state.physicsResult.perSpindleProduction / 60 * friction;
        state.yarnThreads[i].length = Math.min(state.yarnThreads[i].length + perSpindleSpeed * dt * 20, 50);
        state.yarnThreads[i].bobbinSize = Math.min((state.yarnThreads[i].bobbinSize || 0) + perSpindleSpeed * dt * 5, 30);
      }

      if (state.elapsed > 0.5) {
        state.productionHistory.push(state.physicsResult.productionRate);
        state.twistHistory.push(state.physicsResult.twistAvg);
        if (state.productionHistory.length > state.historyMaxLen) {
          state.productionHistory.shift();
          state.twistHistory.shift();
        }
      }
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawWaterChannel();
    drawWater();
    drawFlowArrow();
    drawWoodenFrame();
    drawWaterWheel();
    drawTransmission();
    drawSpindles();
    drawInfoOverlay();
    drawTwistDistribution();
    drawProductionCurve();
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    var dt = Math.min((timestamp - lastTime) / 1000, 0.1);
    lastTime = timestamp;

    update(dt);
    draw();
    updateDataDisplay();

    animId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (animId) return;
    lastTime = 0;
    animId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (animId) {
      cancelAnimationFrame(animId);
      animId = null;
    }
  }

  function updateDataDisplay() {
    if (!state.physicsResult) return;
    var r = state.physicsResult;
    document.getElementById("dataWheelRpm").textContent = r.wheelRpm;
    document.getElementById("dataSpindleRpm").textContent = r.spindleRpm;
    document.getElementById("dataSlippage").textContent = (r.slippageRatio * 100).toFixed(1);
    document.getElementById("dataPerSpindleProd").textContent = r.perSpindleProduction;
    document.getElementById("dataTwist").textContent = r.twistAvg;
    document.getElementById("dataTwistStd").textContent = r.twistStd;
    document.getElementById("dataProduction").textContent = state.totalProduction.toFixed(1);
    document.getElementById("dataElapsed").textContent = state.elapsed.toFixed(0);
    document.getElementById("dataPowerWater").textContent = r.powerWater;
    document.getElementById("dataPowerOutput").textContent = r.powerOutput;
    document.getElementById("dataMaterial").textContent = r.materialName;

    var slippageEl = document.getElementById("dataSlippage");
    if (r.slippageRatio > 0.1) {
      slippageEl.style.color = "#ff6040";
    } else if (r.slippageRatio > 0.05) {
      slippageEl.style.color = "#f0c040";
    } else {
      slippageEl.style.color = "#4fc3f7";
    }

    var stdEl = document.getElementById("dataTwistStd");
    if (r.twistStd > 0.3) {
      stdEl.style.color = "#ff6040";
    } else if (r.twistStd > 0.1) {
      stdEl.style.color = "#f0c040";
    } else {
      stdEl.style.color = "#66bb6a";
    }
  }

  function recalculate() {
    calculatePhysics();
  }

  var controls = [
    { id: "waterFlow", key: "waterFlow", valId: "waterFlowVal", fixed: 1 },
    { id: "spindleCount", key: "spindleCount", valId: "spindleCountVal", fixed: 0 },
    { id: "wheelRadius", key: "wheelRadius", valId: "wheelRadiusVal", fixed: 1 },
    { id: "transRatio", key: "transmissionRatio", valId: "transRatioVal", fixed: 1 },
    { id: "efficiency", key: "efficiency", valId: "efficiencyVal", fixed: 2 },
  ];

  controls.forEach(function (c) {
    var el = document.getElementById(c.id);
    el.addEventListener("input", function () {
      var val = parseFloat(el.value);
      state[c.key] = val;
      document.getElementById(c.valId).textContent = val.toFixed(c.fixed);
      if (c.key === "spindleCount") {
        initYarnThreads();
      }
      recalculate();
    });
  });

  document.getElementById("btnStart").addEventListener("click", function () {
    state.running = true;
    recalculate();
    startLoop();
    document.getElementById("btnStart").disabled = true;
    document.getElementById("btnPause").disabled = false;
  });

  document.getElementById("btnPause").addEventListener("click", function () {
    state.running = false;
    document.getElementById("btnStart").disabled = false;
    document.getElementById("btnPause").disabled = true;
  });

  document.getElementById("btnReset").addEventListener("click", function () {
    state.running = false;
    state.wheelAngle = 0;
    state.spindleAngle = 0;
    state.elapsed = 0;
    state.totalProduction = 0;
    state.productionHistory = [];
    state.twistHistory = [];
    initYarnThreads();
    recalculate();
    stopLoop();
    draw();
    updateDataDisplay();
    document.getElementById("btnStart").disabled = false;
    document.getElementById("btnPause").disabled = true;
  });

  document.getElementById("materialSelect").addEventListener("change", function () {
    state.selectedMaterial = this.value;
    var mat = MATERIALS[state.selectedMaterial];
    state.materialBonus = mat.productionFactor;
    recalculate();
  });

  document.getElementById("btnSaveSnapshot").addEventListener("click", function () {
    if (!state.physicsResult) return;
    var r = state.physicsResult;
    fetch("/api/snapshots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        waterFlow: state.waterFlow,
        spindleCount: state.spindleCount,
        wheelRadius: state.wheelRadius,
        transmissionRatio: state.transmissionRatio,
        efficiency: state.efficiency,
        totalProduction: Math.round(state.totalProduction * 100) / 100,
        elapsedSeconds: Math.round(state.elapsed * 100) / 100,
        material: state.selectedMaterial,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.success) {
          alert("快照已保存！ID: " + d.data.id + " (捻度σ=" + d.data.twist_std + ")");
          loadSnapshots();
        }
      });
  });

  document.getElementById("btnSaveParams").addEventListener("click", function () {
    fetch("/api/params", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "参数-" + new Date().toLocaleTimeString(),
        waterFlow: state.waterFlow,
        spindleCount: state.spindleCount,
        wheelRadius: state.wheelRadius,
        transmissionRatio: state.transmissionRatio,
        efficiency: state.efficiency,
        material: state.selectedMaterial,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.success) {
          alert("参数已保存！ID: " + d.data.id);
          loadSnapshots();
        }
      });
  });

  document.getElementById("btnLoadSnapshots").addEventListener("click", function () {
    loadSnapshots();
  });

  function loadSnapshots() {
    fetch("/api/snapshots")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.success) return;
        var list = document.getElementById("snapshotList");
        list.innerHTML = "";
        var items = d.data.slice(0, 20);
        items.forEach(function (s) {
          var div = document.createElement("div");
          div.className = "snapshot-item";

          var info = document.createElement("span");
          info.className = "info";
          info.innerHTML = "<strong>#" + s.id + "</strong> " + s.water_flow + "m/s " + s.spindle_count + "锭 " + s.total_production + "m <span style='color:#4fc3f7'>σ" + (s.twist_std || 0) + "</span>";

          var actions = document.createElement("span");

          var loadBtn = document.createElement("button");
          loadBtn.className = "load-btn";
          loadBtn.textContent = "加载";
          loadBtn.addEventListener("click", function () {
            state.waterFlow = s.water_flow;
            state.spindleCount = s.spindle_count;
            document.getElementById("waterFlow").value = s.water_flow;
            document.getElementById("spindleCount").value = s.spindle_count;
            document.getElementById("waterFlowVal").textContent = s.water_flow.toFixed(1);
            document.getElementById("spindleCountVal").textContent = s.spindle_count;
            initYarnThreads();
            recalculate();
          });

          var delBtn = document.createElement("button");
          delBtn.className = "del-btn";
          delBtn.textContent = "删除";
          delBtn.addEventListener("click", function () {
            fetch("/api/snapshots/" + s.id, { method: "DELETE" })
              .then(function () { loadSnapshots(); });
          });

          actions.appendChild(loadBtn);
          actions.appendChild(delBtn);
          div.appendChild(info);
          div.appendChild(actions);
          list.appendChild(div);
        });
      });

    fetch("/api/params")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.success) return;
        var list = document.getElementById("snapshotList");
        var sep = document.createElement("div");
        sep.className = "snapshot-item";
        sep.innerHTML = '<span class="info"><strong>── 保存的参数 ──</strong></span><span></span>';
        list.appendChild(sep);

        d.data.slice(0, 10).forEach(function (p) {
          var div = document.createElement("div");
          div.className = "snapshot-item";

          var info = document.createElement("span");
          info.className = "info";
          info.innerHTML = "<strong>P#" + p.id + "</strong> " + p.name + " " + p.water_flow + "m/s " + p.spindle_count + "锭";

          var actions = document.createElement("span");

          var loadBtn = document.createElement("button");
          loadBtn.className = "load-btn";
          loadBtn.textContent = "加载";
          loadBtn.addEventListener("click", function () {
            state.waterFlow = p.water_flow;
            state.spindleCount = p.spindle_count;
            state.wheelRadius = p.wheel_radius;
            state.transmissionRatio = p.transmission_ratio;
            state.efficiency = p.efficiency;
            document.getElementById("waterFlow").value = p.water_flow;
            document.getElementById("spindleCount").value = p.spindle_count;
            document.getElementById("wheelRadius").value = p.wheel_radius;
            document.getElementById("transRatio").value = p.transmission_ratio;
            document.getElementById("efficiency").value = p.efficiency;
            document.getElementById("waterFlowVal").textContent = p.water_flow.toFixed(1);
            document.getElementById("spindleCountVal").textContent = p.spindle_count;
            document.getElementById("wheelRadiusVal").textContent = p.wheel_radius.toFixed(1);
            document.getElementById("transRatioVal").textContent = p.transmission_ratio.toFixed(1);
            document.getElementById("efficiencyVal").textContent = p.efficiency.toFixed(2);
            initYarnThreads();
            recalculate();
          });

          var delBtn = document.createElement("button");
          delBtn.className = "del-btn";
          delBtn.textContent = "删除";
          delBtn.addEventListener("click", function () {
            fetch("/api/params/" + p.id, { method: "DELETE" })
              .then(function () { loadSnapshots(); });
          });

          actions.appendChild(loadBtn);
          actions.appendChild(delBtn);
          div.appendChild(info);
          div.appendChild(actions);
          list.appendChild(div);
        });
      });
  }

  function loadSpindleConfigs() {
    fetch("/api/spindle-config")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.success) return;
        var select = document.getElementById("configSelect");
        select.innerHTML = '<option value="">-- 选择锭数配置 --</option>';
        d.data.forEach(function (cfg) {
          var opt = document.createElement("option");
          opt.value = cfg.id;
          opt.textContent = cfg.spindle_count + "锭 - " + cfg.name + " (CV:" + (cfg.twist_cv || 0).toFixed(3) + ")";
          select.appendChild(opt);
        });
      });
  }

  function loadAncientMaterials() {
    fetch("/api/ancient-materials")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.success || !d.data || d.data.length === 0) return;
        var select = document.getElementById("materialSelect");
        select.innerHTML = "";
        d.data.forEach(function (m) {
          var opt = document.createElement("option");
          opt.value = m.code;
          opt.textContent = m.name + " (" + m.era + ") - " + m.description;
          select.appendChild(opt);
        });
        if (d.data.length > 0) {
          select.value = "hemp";
        }
      })
      .catch(function () {});
  }

  function loadCraftTypes() {
    fetch("/api/ancient-crafts")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.success || !d.data || d.data.length === 0) return;
        var select = document.getElementById("craftSelect");
        select.innerHTML = '<option value="water_wheel">水转大纺车</option>';
        d.data.forEach(function (c) {
          var opt = document.createElement("option");
          opt.value = c.code;
          opt.textContent = c.name + " (" + c.era + ")";
          select.appendChild(opt);
        });
      })
      .catch(function () {});
  }

  function applySpindleConfig(cfg) {
    if (!cfg) return;
    if (cfg.params_json) {
      try {
        var params = JSON.parse(cfg.params_json);
        if (params.waterFlow !== undefined) {
          state.waterFlow = params.waterFlow;
          document.getElementById("waterFlow").value = params.waterFlow;
          document.getElementById("waterFlowVal").textContent = params.waterFlow.toFixed(1);
        }
        if (params.spindleCount !== undefined) {
          state.spindleCount = params.spindleCount;
          document.getElementById("spindleCount").value = params.spindleCount;
          document.getElementById("spindleCountVal").textContent = params.spindleCount;
        }
        if (params.params && params.params.wheelRadius !== undefined) {
          state.wheelRadius = params.params.wheelRadius;
          document.getElementById("wheelRadius").value = params.params.wheelRadius;
          document.getElementById("wheelRadiusVal").textContent = params.params.wheelRadius.toFixed(1);
        }
        if (params.params && params.params.transmissionRatio !== undefined) {
          state.transmissionRatio = params.params.transmissionRatio;
          document.getElementById("transRatio").value = params.params.transmissionRatio;
          document.getElementById("transRatioVal").textContent = params.params.transmissionRatio.toFixed(1);
        }
        if (params.params && params.params.efficiency !== undefined) {
          state.efficiency = params.params.efficiency;
          document.getElementById("efficiency").value = params.params.efficiency;
          document.getElementById("efficiencyVal").textContent = params.params.efficiency.toFixed(2);
        }
      } catch (e) {}
    }

    var qualityEl = document.getElementById("configQuality");
    qualityEl.textContent = cfg.quality_grade || "-";
    qualityEl.className = "config-value quality-" + (cfg.quality_grade || "");

    document.getElementById("configPerSpindle").textContent = cfg.actual_production_per_spindle ? (cfg.actual_production_per_spindle + " m/min") : "-";
    document.getElementById("configTotalVsCount").textContent = cfg.total_production_rate ? (cfg.total_production_rate.toFixed(2) + " / " + cfg.spindle_count + "锭") : "-";
    document.getElementById("configCv").textContent = cfg.twist_cv ? (cfg.twist_cv.toFixed(3)) : "-";

    initYarnThreads();
    recalculate();
  }

  function generateCurrentConfig() {
    var count = state.spindleCount;
    fetch("/api/spindle-config/calculate-and-save/" + count + "?waterFlow=" + state.waterFlow + "&wheelRadius=" + state.wheelRadius + "&transmissionRatio=" + state.transmissionRatio + "&efficiency=" + state.efficiency, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: state.spindleCount + "锭配置",
        description: "通过前端生成的" + state.spindleCount + "锭工艺配置",
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.success) {
          alert("配置已保存！ID:" + d.data.id + " 质量等级:" + d.data.quality_grade);
          loadSpindleConfigs();
        }
      });
  }

  function batchGenerateConfigs() {
    fetch("/api/spindle-config/batch-generate?waterFlow=" + state.waterFlow + "&wheelRadius=" + state.wheelRadius + "&transmissionRatio=" + state.transmissionRatio + "&efficiency=" + state.efficiency, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ counts: [4, 8, 12, 16, 20, 24, 28, 32] }),
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.success) {
          alert("已批量生成 " + d.data.length + " 个配置：" + d.data.map(function (c) { return c.count + "锭"; }).join(", "));
          loadSpindleConfigs();
        }
      });
  }

  function drawCompareChart(configs) {
    var canvas = document.getElementById("compareChart");
    if (!canvas) return;
    var cctx = canvas.getContext("2d");
    var w = canvas.width;
    var h = canvas.height;

    cctx.clearRect(0, 0, w, h);
    if (!configs || configs.length === 0) return;

    var padding = { left: 40, right: 10, top: 10, bottom: 25 };
    var chartW = w - padding.left - padding.right;
    var chartH = h - padding.top - padding.bottom;

    var maxPerSpindleProd = Math.max.apply(null, configs.map(function (c) { return c.actual_production_per_spindle; })) * 1.1;
    var maxTwist = Math.max.apply(null, configs.map(function (c) { return c.avg_twist; })) * 1.1;
    var maxSlippage = Math.max.apply(null, configs.map(function (c) { return c.slippage_ratio; })) * 1.1 || 0.5;

    var n = configs.length;
    var stepX = n > 0 ? chartW / n : 0;

    cctx.strokeStyle = "#2a3a5e";
    cctx.lineWidth = 1;
    cctx.beginPath();
    cctx.moveTo(padding.left, padding.top);
    cctx.lineTo(padding.left, padding.top + chartH);
    cctx.lineTo(padding.left + chartW, padding.top + chartH);
    cctx.stroke();

    cctx.font = "10px 'Microsoft YaHei'";
    cctx.textAlign = "center";
    configs.forEach(function (cfg, i) {
      var x = padding.left + stepX * (i + 0.5);
      cctx.fillStyle = "#7080a0";
      cctx.fillText(cfg.spindle_count + "锭", x, padding.top + chartH + 15);

      var prodH = (cfg.actual_production_per_spindle / maxPerSpindleProd) * chartH;
      var prodY = padding.top + chartH - prodH;
      cctx.fillStyle = "#4fc3f7";
      cctx.globalAlpha = 0.7;
      cctx.fillRect(x - 6, prodY, 12, prodH);
      cctx.globalAlpha = 1;

      var twistH = (cfg.avg_twist / maxTwist) * chartH;
      var twistY = padding.top + chartH - twistH;
      cctx.fillStyle = "#66bb6a";
      cctx.globalAlpha = 0.7;
      cctx.fillRect(x + 8, twistY, 12, twistH);
      cctx.globalAlpha = 1;

      var slipH = (cfg.slippage_ratio / maxSlippage) * chartH;
      var slipY = padding.top + chartH - slipH;
      cctx.fillStyle = "#f0c040";
      cctx.globalAlpha = 0.7;
      cctx.fillRect(x - 20, slipY, 12, slipH);
      cctx.globalAlpha = 1;
    });

    cctx.fillStyle = "#f0c040";
    cctx.font = "9px 'Microsoft YaHei'";
    cctx.textAlign = "left";
    cctx.fillText("锭数分布对比", padding.left, padding.top - 2);
  }

  function toggleCompareView() {
    var view = document.getElementById("compareView");
    view.classList.toggle("hidden");
    if (!view.classList.contains("hidden")) {
      fetch("/api/distribution-comparison")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.success) {
            drawCompareChart(d.data.configs);
          }
        });
    }
  }

  document.getElementById("configSelect").addEventListener("change", function () {
    var id = this.value;
    if (!id) return;
    fetch("/api/spindle-config/" + id)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.success) {
          applySpindleConfig(d.data);
        }
      });
  });

  document.getElementById("btnGenerateConfig").addEventListener("click", generateCurrentConfig);
  document.getElementById("btnBatchConfigs").addEventListener("click", batchGenerateConfigs);
  document.getElementById("btnCompareConfigs").addEventListener("click", toggleCompareView);

  loadSpindleConfigs();
  loadAncientMaterials();
  loadCraftTypes();
  recalculate();
  draw();
  startLoop();
})();
