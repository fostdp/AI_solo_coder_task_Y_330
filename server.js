const express = require("express");
const path = require("path");
const db = require("./database");
const { AncientTextileMachinery, analyzeDistribution } = require("./physics");

const app = express();
const PORT = 3002;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function createMachineFromQuery(query) {
  const machine = new AncientTextileMachinery({
    wheelRadius: parseFloat(query.wheelRadius) || 2.0,
    transmissionRatio: parseFloat(query.transmissionRatio) || 3.5,
    efficiency: parseFloat(query.efficiency) || 0.4,
    slippageCoefficient: parseFloat(query.slippageCoefficient) || 0.012,
    spindleFrictionBase: parseFloat(query.frictionVariation) || 0.03,
  });
  machine.setWaterFlow(parseFloat(query.waterFlow) || 1.0);
  machine.setSpindleCount(parseInt(query.spindleCount) || 8);
  return machine;
}

app.get("/api/calculate", (req, res) => {
  const machine = createMachineFromQuery(req.query);
  const result = machine.calculate();
  res.json({ success: true, data: result });
});

app.get("/api/spindle-config/generate/:count", (req, res) => {
  const count = parseInt(req.params.count);
  const machine = createMachineFromQuery(req.query);
  machine.setSpindleCount(count);
  const result = machine.calculate();

  const twistData = result.perSpindleData.map(s => s.twistPerMeter);
  const prodData = result.perSpindleData.map(s => s.productionRate);
  const frictionFactors = machine.getSpindleFrictionFactors();

  const twistAnalysis = analyzeDistribution(twistData, "twist");
  const prodAnalysis = analyzeDistribution(prodData, "production");

  const config = {
    spindle_count: count,
    name: count + "锭标准配置",
    description: count + "锭水转大纺车工艺配置",
    nominal_production_per_spindle: (result.windingSpeed).toFixed(2),
    actual_production_per_spindle: result.perSpindleProduction,
    total_production_rate: result.productionRate,
    avg_twist: result.twistAvg,
    twist_min: result.twistMin,
    twist_max: result.twistMax,
    twist_std: result.twistStd,
    twist_cv: result.twistCv,
    quality_grade: result.qualityGrade,
    slippage_ratio: result.slippageRatio,
    effective_rpm: result.spindleRpm,
    power_consumption_per_spindle: result.spindleCount > 0 ? (result.powerOutput / result.spindleCount).toFixed(2) : 0,
    params_json: JSON.stringify(machine.toConfig()),
    twist_distribution_json: JSON.stringify(twistData),
    production_distribution_json: JSON.stringify(prodData),
    friction_factors_json: JSON.stringify(frictionFactors),
  };

  res.json({
    success: true,
    data: {
      config: config,
      analysis: {
        twist: twistAnalysis,
        production: prodAnalysis,
      },
      perSpindleData: result.perSpindleData,
      fullResult: result,
    },
  });
});

app.post("/api/spindle-config/calculate-and-save/:count", (req, res) => {
  try {
    const count = parseInt(req.params.count);
    const machine = createMachineFromQuery(req.query);
    machine.setSpindleCount(count);
    const result = machine.calculate();

    const twistData = result.perSpindleData.map(s => s.twistPerMeter);
    const prodData = result.perSpindleData.map(s => s.productionRate);
    const frictionFactors = machine.getSpindleFrictionFactors();

    const configData = {
      spindle_count: count,
      name: req.body.name || (count + "锭配置"),
      description: req.body.description || (count + "锭水转大纺车工艺配置"),
      nominal_production_per_spindle: parseFloat(result.windingSpeed.toFixed(2)),
      actual_production_per_spindle: result.perSpindleProduction,
      total_production_rate: result.productionRate,
      avg_twist: result.twistAvg,
      twist_min: result.twistMin,
      twist_max: result.twistMax,
      twist_std: result.twistStd,
      twist_cv: result.twistCv,
      quality_grade: result.qualityGrade,
      slippage_ratio: result.slippageRatio,
      effective_rpm: result.spindleRpm,
      power_consumption_per_spindle: result.spindleCount > 0 ? parseFloat((result.powerOutput / result.spindleCount).toFixed(2)) : 0,
      params_json: JSON.stringify(machine.toConfig()),
      twist_distribution_json: JSON.stringify(twistData),
      production_distribution_json: JSON.stringify(prodData),
      friction_factors_json: JSON.stringify(frictionFactors),
    };

    const id = db.saveSpindleConfig(configData);

    const twistAnalysis = analyzeDistribution(twistData, "twist");
    const prodAnalysis = analyzeDistribution(prodData, "production");

    if (id) {
      db.saveDistributionAnalysis({
        config_id: id,
        analysis_type: "twist_distribution",
        metric_name: "捻度",
        min_val: twistAnalysis.min,
        max_val: twistAnalysis.max,
        mean_val: twistAnalysis.mean,
        median_val: twistAnalysis.median,
        std_val: twistAnalysis.std,
        cv_val: twistAnalysis.cv,
        data_json: JSON.stringify(twistData),
      });
      db.saveDistributionAnalysis({
        config_id: id,
        analysis_type: "production_distribution",
        metric_name: "产量",
        min_val: prodAnalysis.min,
        max_val: prodAnalysis.max,
        mean_val: prodAnalysis.mean,
        median_val: prodAnalysis.median,
        std_val: prodAnalysis.std,
        cv_val: prodAnalysis.cv,
        data_json: JSON.stringify(prodData),
      });
    }

    res.json({
      success: true,
      data: {
        id: id,
        ...configData,
        analysis: { twist: twistAnalysis, production: prodAnalysis },
      },
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.post("/api/spindle-config/batch-generate", (req, res) => {
  try {
    const counts = req.body.counts || [4, 8, 16, 24, 32];
    const results = [];

    for (var i = 0; i < counts.length; i++) {
      const count = counts[i];
      const machine = createMachineFromQuery(req.query);
      machine.setSpindleCount(count);
      const result = machine.calculate();

      const twistData = result.perSpindleData.map(s => s.twistPerMeter);
      const prodData = result.perSpindleData.map(s => s.productionRate);
      const frictionFactors = machine.getSpindleFrictionFactors();
      const twistAnalysis = analyzeDistribution(twistData, "twist");

      const configData = {
        spindle_count: count,
        name: count + "锭配置",
        nominal_production_per_spindle: parseFloat(result.windingSpeed.toFixed(2)),
        actual_production_per_spindle: result.perSpindleProduction,
        total_production_rate: result.productionRate,
        avg_twist: result.twistAvg,
        twist_min: result.twistMin,
        twist_max: result.twistMax,
        twist_std: result.twistStd,
        twist_cv: result.twistCv,
        quality_grade: result.qualityGrade,
        slippage_ratio: result.slippageRatio,
        effective_rpm: result.spindleRpm,
        power_consumption_per_spindle: result.spindleCount > 0 ? parseFloat((result.powerOutput / result.spindleCount).toFixed(2)) : 0,
        params_json: JSON.stringify(machine.toConfig()),
        twist_distribution_json: JSON.stringify(twistData),
        production_distribution_json: JSON.stringify(prodData),
        friction_factors_json: JSON.stringify(frictionFactors),
      };

      const id = db.saveSpindleConfig(configData);
      results.push({ id: id, count: count, ...configData, twistCv: result.twistCv, quality: result.qualityGrade });
    }

    res.json({ success: true, data: results });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/spindle-config", (req, res) => {
  try {
    const configs = db.getSpindleConfigs();
    res.json({ success: true, data: configs });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/spindle-config/:id", (req, res) => {
  try {
    var config;
    if (req.params.id === "count") {
      config = db.getSpindleConfigByCount(parseInt(req.query.count));
    } else {
      config = db.getSpindleConfigById(req.params.id);
    }
    if (!config) return res.status(404).json({ success: false, error: "未找到配置" });

    if (config.twist_distribution_json) {
      try {
        config.twist_distribution = JSON.parse(config.twist_distribution_json);
      } catch (e) {}
    }
    if (config.production_distribution_json) {
      try {
        config.production_distribution = JSON.parse(config.production_distribution_json);
      } catch (e) {}
    }
    if (config.friction_factors_json) {
      try {
        config.friction_factors = JSON.parse(config.friction_factors_json);
      } catch (e) {}
    }

    res.json({ success: true, data: config });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.delete("/api/spindle-config/:id", (req, res) => {
  try {
    db.deleteSpindleConfig(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/spindle-config/:id/analysis", (req, res) => {
  try {
    const analysis = db.getDistributionAnalysisByConfigId(req.params.id);
    res.json({ success: true, data: analysis });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/distribution-comparison", (req, res) => {
  try {
    var configs;
    if (req.query.ids) {
      const ids = req.query.ids.split(",").map(function (s) { return parseInt(s.trim()); });
      configs = db.getDistributionComparison(ids);
    } else {
      configs = db.getSpindleConfigs();
    }

    const comparison = {
      configs: configs,
      metrics: {
        spindleCounts: configs.map(function (c) { return c.spindle_count; }),
        totalProductions: configs.map(function (c) { return c.total_production_rate; }),
        perSpindleProductions: configs.map(function (c) { return c.actual_production_per_spindle; }),
        avgTwists: configs.map(function (c) { return c.avg_twist; }),
        twistStds: configs.map(function (c) { return c.twist_std; }),
        twistCvs: configs.map(function (c) { return c.twist_cv; }),
        slippageRatios: configs.map(function (c) { return c.slippage_ratio; }),
        effectiveRpms: configs.map(function (c) { return c.effective_rpm; }),
        qualityGrades: configs.map(function (c) { return c.quality_grade; }),
      },
    };

    res.json({ success: true, data: comparison });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.post("/api/params", (req, res) => {
  try {
    const params = {
      name: req.body.name || "未命名",
      water_flow: parseFloat(req.body.waterFlow) || 1.0,
      spindle_count: parseInt(req.body.spindleCount) || 8,
      wheel_radius: parseFloat(req.body.wheelRadius) || 2.0,
      transmission_ratio: parseFloat(req.body.transmissionRatio) || 3.5,
      efficiency: parseFloat(req.body.efficiency) || 0.4,
      slippage_coefficient: parseFloat(req.body.slippageCoefficient) || 0.012,
      friction_variation: parseFloat(req.body.frictionVariation) || 0.03,
    };
    const id = db.saveParams(params);
    res.json({ success: true, data: { id, ...params } });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/params", (req, res) => {
  try {
    const params = db.getParams();
    res.json({ success: true, data: params });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/params/:id", (req, res) => {
  try {
    const param = db.getParamsById(req.params.id);
    if (!param) return res.status(404).json({ success: false, error: "未找到" });
    res.json({ success: true, data: param });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.delete("/api/params/:id", (req, res) => {
  try {
    db.deleteParams(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.post("/api/snapshots", (req, res) => {
  try {
    const machine = new AncientTextileMachinery({
      wheelRadius: parseFloat(req.body.wheelRadius) || 2.0,
      transmissionRatio: parseFloat(req.body.transmissionRatio) || 3.5,
      efficiency: parseFloat(req.body.efficiency) || 0.4,
    });
    machine.setWaterFlow(parseFloat(req.body.waterFlow) || 1.0);
    machine.setSpindleCount(parseInt(req.body.spindleCount) || 8);
    const result = machine.calculate();

    const snapshot = {
      param_id: req.body.paramId || null,
      water_flow: result.waterFlow,
      spindle_count: result.spindleCount,
      wheel_rpm: result.wheelRpm,
      spindle_rpm: result.spindleRpm,
      nominal_spindle_rpm: result.nominalSpindleRpm,
      slippage_ratio: result.slippageRatio,
      twist_per_meter: result.twistPerMeter,
      twist_min: result.twistMin,
      twist_max: result.twistMax,
      twist_avg: result.twistAvg,
      twist_std: result.twistStd,
      twist_variance: result.twistVariance,
      twist_range: result.twistRange,
      twist_cv: result.twistCv,
      quality_grade: result.qualityGrade,
      quality_label: result.qualityLabel,
      per_spindle_production: result.perSpindleProduction,
      winding_speed: result.windingSpeed,
      production_rate: result.productionRate,
      total_production: req.body.totalProduction || 0,
      elapsed_seconds: req.body.elapsedSeconds || 0,
      power_water: result.powerWater,
      power_output: result.powerOutput,
      machine_config_json: JSON.stringify(machine.toConfig()),
      yarn_params_json: JSON.stringify(result.perSpindleData),
    };
    const id = db.saveSnapshot(snapshot);
    res.json({ success: true, data: { id, ...snapshot } });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/snapshots", (req, res) => {
  try {
    const snapshots = req.query.paramId
      ? db.getSnapshotsByParamId(req.query.paramId)
      : db.getSnapshots();
    res.json({ success: true, data: snapshots });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.delete("/api/snapshots/:id", (req, res) => {
  try {
    db.deleteSnapshot(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/machine/defaults", (req, res) => {
  res.json({
    success: true,
    data: {
      DEFAULT_PARAMS: require("./physics").DEFAULT_PARAMS,
    },
  });
});

app.get("/api/ancient-materials", (req, res) => {
  try {
    var materials = db.getAncientMaterials();
    res.json({ success: true, data: materials });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/ancient-materials/:code", (req, res) => {
  try {
    var materials = db.getAncientMaterials();
    var mat = materials.find(function (m) { return m.code === req.params.code; });
    if (!mat) return res.status(404).json({ success: false, error: "未找到原料" });
    res.json({ success: true, data: mat });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/ancient-crafts", (req, res) => {
  try {
    var crafts = db.getAncientCrafts();
    res.json({ success: true, data: crafts });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/ancient-crafts/:code", (req, res) => {
  try {
    var crafts = db.getAncientCrafts();
    var craft = crafts.find(function (c) { return c.code === req.params.code; });
    if (!craft) return res.status(404).json({ success: false, error: "未找到工艺" });
    res.json({ success: true, data: craft });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/production-benchmarks", (req, res) => {
  try {
    var benchmarks = db.getProductionBenchmarks(req.query.craft, req.query.material);
    res.json({ success: true, data: benchmarks });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/production-analysis", (req, res) => {
  try {
    var analysis = db.getProductionAnalysis(req.query.craft, req.query.material);
    res.json({ success: true, data: analysis });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/api/production-comparison", (req, res) => {
  try {
    var craftCode = req.query.craft || "water_wheel";
    var materialCode = req.query.material || "hemp";

    var analysis = db.getProductionAnalysis(craftCode, materialCode);
    var allMaterials = db.getAncientMaterials();
    var allCrafts = db.getAncientCrafts();

    var currentMaterial = allMaterials.find(function (m) { return m.code === materialCode; });
    var currentCraft = allCrafts.find(function (c) { return c.code === craftCode; });

    var machine = new AncientTextileMachinery({
      wheelRadius: currentCraft ? currentCraft.typical_transmission_ratio > 0 ? 2.0 : 2.0 : 2.0,
      transmissionRatio: currentCraft ? currentCraft.typical_transmission_ratio : 3.5,
      efficiency: currentCraft ? currentCraft.typical_efficiency : 0.4,
    });
    machine.setWaterFlow(1.0);

    var maxSpindles = currentCraft ? currentCraft.max_spindle_count : 32;
    var simResults = [];
    var spindleCounts = [1, 2, 4, 8, 12, 16, 20, 24, 28, 32].filter(function (n) { return n <= maxSpindles; });

    for (var i = 0; i < spindleCounts.length; i++) {
      machine.setSpindleCount(spindleCounts[i]);
      var result = machine.calculate();
      simResults.push({
        spindleCount: spindleCounts[i],
        perSpindleProd: result.perSpindleProduction,
        totalProduction: result.productionRate,
        avgTwist: result.twistAvg,
        slippage: result.slippageRatio,
        quality: result.qualityGrade,
      });
    }

    res.json({
      success: true,
      data: {
        craft: currentCraft,
        material: currentMaterial,
        simulation: simResults,
        benchmarks: analysis.benchmarks,
        efficiencyCurve: analysis.efficiencyCurve,
        scalability: analysis.scalability,
      },
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

db.initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log("纺织机械框架服务器已启动: http://localhost:" + PORT);
    console.log("古代水转大纺车模拟系统 - 统一框架版本");
  });
});
