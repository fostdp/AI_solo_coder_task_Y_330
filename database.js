const initSqlJs = require("sql.js");
const path = require("path");
const fs = require("fs");

const DB_PATH = path.join(__dirname, "spinning.db");

let db = null;
let saveTimer = null;

async function initDatabase() {
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    try {
      const fileBuffer = fs.readFileSync(DB_PATH);
      db = new SQL.Database(fileBuffer);
    } catch (e) {
      console.log("数据库文件损坏，创建新数据库:", e.message);
      db = new SQL.Database();
    }
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS process_params (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT '未命名',
      water_flow REAL NOT NULL DEFAULT 1.0,
      spindle_count INTEGER NOT NULL DEFAULT 8,
      wheel_radius REAL NOT NULL DEFAULT 2.0,
      transmission_ratio REAL NOT NULL DEFAULT 3.5,
      efficiency REAL NOT NULL DEFAULT 0.4,
      slippage_coefficient REAL NOT NULL DEFAULT 0.012,
      friction_variation REAL NOT NULL DEFAULT 0.03,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS spinning_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      param_id INTEGER,
      water_flow REAL NOT NULL,
      spindle_count INTEGER NOT NULL,
      wheel_rpm REAL NOT NULL,
      spindle_rpm REAL NOT NULL,
      nominal_spindle_rpm REAL NOT NULL DEFAULT 0,
      slippage_ratio REAL NOT NULL DEFAULT 0,
      twist_per_meter REAL NOT NULL,
      twist_min REAL NOT NULL DEFAULT 0,
      twist_max REAL NOT NULL DEFAULT 0,
      twist_avg REAL NOT NULL DEFAULT 0,
      twist_std REAL NOT NULL DEFAULT 0,
      twist_variance REAL NOT NULL DEFAULT 0,
      twist_range REAL NOT NULL DEFAULT 0,
      twist_cv REAL NOT NULL DEFAULT 0,
      quality_grade TEXT DEFAULT '',
      quality_label TEXT DEFAULT '',
      per_spindle_production REAL NOT NULL DEFAULT 0,
      winding_speed REAL NOT NULL,
      production_rate REAL NOT NULL,
      total_production REAL NOT NULL DEFAULT 0,
      elapsed_seconds REAL NOT NULL DEFAULT 0,
      power_water REAL NOT NULL DEFAULT 0,
      power_output REAL NOT NULL DEFAULT 0,
      machine_config_json TEXT DEFAULT '',
      yarn_params_json TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS spindle_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT '未命名配置',
      spindle_count INTEGER NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      nominal_production_per_spindle REAL NOT NULL DEFAULT 0,
      actual_production_per_spindle REAL NOT NULL DEFAULT 0,
      total_production_rate REAL NOT NULL DEFAULT 0,
      avg_twist REAL NOT NULL DEFAULT 0,
      twist_min REAL NOT NULL DEFAULT 0,
      twist_max REAL NOT NULL DEFAULT 0,
      twist_std REAL NOT NULL DEFAULT 0,
      twist_cv REAL NOT NULL DEFAULT 0,
      quality_grade TEXT DEFAULT '',
      slippage_ratio REAL NOT NULL DEFAULT 0,
      effective_rpm REAL NOT NULL DEFAULT 0,
      power_consumption_per_spindle REAL NOT NULL DEFAULT 0,
      params_json TEXT DEFAULT '',
      twist_distribution_json TEXT DEFAULT '',
      production_distribution_json TEXT DEFAULT '',
      friction_factors_json TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS config_distribution_analysis (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      config_id INTEGER,
      analysis_type TEXT NOT NULL,
      metric_name TEXT NOT NULL,
      min_val REAL NOT NULL,
      max_val REAL NOT NULL,
      mean_val REAL NOT NULL,
      median_val REAL NOT NULL,
      std_val REAL NOT NULL,
      cv_val REAL NOT NULL,
      data_json TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (config_id) REFERENCES spindle_configs(id) ON DELETE CASCADE
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS ancient_materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      era TEXT NOT NULL DEFAULT '',
      description TEXT DEFAULT '',
      twist_factor REAL NOT NULL DEFAULT 1.0,
      production_factor REAL NOT NULL DEFAULT 1.0,
      fiber_length_mm REAL NOT NULL DEFAULT 0,
      fiber_diameter_um REAL NOT NULL DEFAULT 0,
      optimal_twist_range TEXT DEFAULT '',
      color_hex TEXT DEFAULT '#c8b878',
      source TEXT DEFAULT ''
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS ancient_crafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      era TEXT NOT NULL DEFAULT '',
      description TEXT DEFAULT '',
      power_source TEXT DEFAULT '',
      max_spindle_count INTEGER NOT NULL DEFAULT 8,
      typical_transmission_ratio REAL NOT NULL DEFAULT 3.5,
      typical_efficiency REAL NOT NULL DEFAULT 0.4,
      historical_reference TEXT DEFAULT ''
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS production_benchmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      craft_code TEXT NOT NULL,
      material_code TEXT NOT NULL,
      spindle_count INTEGER NOT NULL,
      production_per_spindle REAL NOT NULL DEFAULT 0,
      total_production_rate REAL NOT NULL DEFAULT 0,
      avg_twist REAL NOT NULL DEFAULT 0,
      benchmark_source TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);

  seedAncientData();

  var alterStatements = [
    "ALTER TABLE process_params ADD COLUMN slippage_coefficient REAL NOT NULL DEFAULT 0.012",
    "ALTER TABLE process_params ADD COLUMN friction_variation REAL NOT NULL DEFAULT 0.03",
    "ALTER TABLE spinning_snapshots ADD COLUMN nominal_spindle_rpm REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN slippage_ratio REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN twist_min REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN twist_max REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN twist_avg REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN twist_std REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN twist_variance REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN twist_range REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN twist_cv REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN quality_grade TEXT DEFAULT ''",
    "ALTER TABLE spinning_snapshots ADD COLUMN quality_label TEXT DEFAULT ''",
    "ALTER TABLE spinning_snapshots ADD COLUMN per_spindle_production REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN power_water REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN power_output REAL NOT NULL DEFAULT 0",
    "ALTER TABLE spinning_snapshots ADD COLUMN machine_config_json TEXT DEFAULT ''",
    "ALTER TABLE spinning_snapshots ADD COLUMN yarn_params_json TEXT DEFAULT ''",
  ];
  for (var i = 0; i < alterStatements.length; i++) {
    try {
      db.run(alterStatements[i]);
    } catch (e) {}
  }

  saveDb();
  console.log("数据库初始化完成（纺织机械框架）");
  return db;
}

function saveDb() {
  if (!db) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(function () {
    try {
      var data = db.export();
      var buffer = Buffer.from(data);
      fs.writeFileSync(DB_PATH, buffer);
    } catch (e) {
      console.error("数据库保存失败:", e.message);
    }
  }, 300);
}

function getDb() {
  return db;
}

function saveParams(params) {
  db.run(
    "INSERT INTO process_params (name, water_flow, spindle_count, wheel_radius, transmission_ratio, efficiency, slippage_coefficient, friction_variation) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [
      params.name,
      params.water_flow,
      params.spindle_count,
      params.wheel_radius,
      params.transmission_ratio,
      params.efficiency,
      params.slippage_coefficient || 0.012,
      params.friction_variation || 0.03,
    ]
  );
  var result = db.exec("SELECT last_insert_rowid() as id");
  var id = result.length > 0 ? result[0].values[0][0] : null;
  saveDb();
  return id;
}

function getParams() {
  var result = db.exec("SELECT * FROM process_params ORDER BY created_at DESC");
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getParamsById(id) {
  var result = db.exec("SELECT * FROM process_params WHERE id = ?", [id]);
  if (result.length === 0 || result[0].values.length === 0) return null;
  var cols = result[0].columns;
  var row = result[0].values[0];
  var obj = {};
  cols.forEach(function (c, i) { obj[c] = row[i]; });
  return obj;
}

function deleteParams(id) {
  db.run("DELETE FROM process_params WHERE id = ?", [id]);
  saveDb();
}

function saveSnapshot(snapshot) {
  db.run(
    "INSERT INTO spinning_snapshots (param_id, water_flow, spindle_count, wheel_rpm, spindle_rpm, nominal_spindle_rpm, slippage_ratio, twist_per_meter, twist_min, twist_max, twist_avg, twist_std, twist_variance, twist_range, twist_cv, quality_grade, quality_label, per_spindle_production, winding_speed, production_rate, total_production, elapsed_seconds, power_water, power_output, machine_config_json, yarn_params_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [
      snapshot.param_id,
      snapshot.water_flow,
      snapshot.spindle_count,
      snapshot.wheel_rpm,
      snapshot.spindle_rpm,
      snapshot.nominal_spindle_rpm || 0,
      snapshot.slippage_ratio || 0,
      snapshot.twist_per_meter,
      snapshot.twist_min || 0,
      snapshot.twist_max || 0,
      snapshot.twist_avg || 0,
      snapshot.twist_std || 0,
      snapshot.twist_variance || 0,
      snapshot.twist_range || 0,
      snapshot.twist_cv || 0,
      snapshot.quality_grade || '',
      snapshot.quality_label || '',
      snapshot.per_spindle_production || 0,
      snapshot.winding_speed,
      snapshot.production_rate,
      snapshot.total_production,
      snapshot.elapsed_seconds,
      snapshot.power_water || 0,
      snapshot.power_output || 0,
      snapshot.machine_config_json || '',
      snapshot.yarn_params_json || '',
    ]
  );
  var result = db.exec("SELECT last_insert_rowid() as id");
  var id = result.length > 0 ? result[0].values[0][0] : null;
  saveDb();
  return id;
}

function getSnapshots() {
  var result = db.exec("SELECT * FROM spinning_snapshots ORDER BY created_at DESC");
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getSnapshotsByParamId(paramId) {
  var result = db.exec("SELECT * FROM spinning_snapshots WHERE param_id = ? ORDER BY created_at DESC", [paramId]);
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function deleteSnapshot(id) {
  db.run("DELETE FROM spinning_snapshots WHERE id = ?", [id]);
  saveDb();
}

function saveSpindleConfig(config) {
  var existing = db.exec("SELECT id FROM spindle_configs WHERE spindle_count = ?", [config.spindle_count]);
  if (existing.length > 0 && existing[0].values.length > 0) {
    db.run(
      "UPDATE spindle_configs SET name=?, description=?, nominal_production_per_spindle=?, actual_production_per_spindle=?, total_production_rate=?, avg_twist=?, twist_min=?, twist_max=?, twist_std=?, twist_cv=?, quality_grade=?, slippage_ratio=?, effective_rpm=?, power_consumption_per_spindle=?, params_json=?, twist_distribution_json=?, production_distribution_json=?, friction_factors_json=?, updated_at=datetime('now','localtime') WHERE spindle_count=?",
      [
        config.name,
        config.description || '',
        config.nominal_production_per_spindle || 0,
        config.actual_production_per_spindle || 0,
        config.total_production_rate || 0,
        config.avg_twist || 0,
        config.twist_min || 0,
        config.twist_max || 0,
        config.twist_std || 0,
        config.twist_cv || 0,
        config.quality_grade || '',
        config.slippage_ratio || 0,
        config.effective_rpm || 0,
        config.power_consumption_per_spindle || 0,
        config.params_json || '',
        config.twist_distribution_json || '',
        config.production_distribution_json || '',
        config.friction_factors_json || '',
        config.spindle_count,
      ]
    );
    return existing[0].values[0][0];
  } else {
    db.run(
      "INSERT INTO spindle_configs (name, spindle_count, description, nominal_production_per_spindle, actual_production_per_spindle, total_production_rate, avg_twist, twist_min, twist_max, twist_std, twist_cv, quality_grade, slippage_ratio, effective_rpm, power_consumption_per_spindle, params_json, twist_distribution_json, production_distribution_json, friction_factors_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        config.name,
        config.spindle_count,
        config.description || '',
        config.nominal_production_per_spindle || 0,
        config.actual_production_per_spindle || 0,
        config.total_production_rate || 0,
        config.avg_twist || 0,
        config.twist_min || 0,
        config.twist_max || 0,
        config.twist_std || 0,
        config.twist_cv || 0,
        config.quality_grade || '',
        config.slippage_ratio || 0,
        config.effective_rpm || 0,
        config.power_consumption_per_spindle || 0,
        config.params_json || '',
        config.twist_distribution_json || '',
        config.production_distribution_json || '',
        config.friction_factors_json || '',
      ]
    );
  }
  var result = db.exec("SELECT last_insert_rowid() as id");
  var id = result.length > 0 ? result[0].values[0][0] : null;
  saveDb();
  return id;
}

function getSpindleConfigs() {
  var result = db.exec("SELECT * FROM spindle_configs ORDER BY spindle_count ASC");
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getSpindleConfigById(id) {
  var result = db.exec("SELECT * FROM spindle_configs WHERE id = ?", [id]);
  if (result.length === 0 || result[0].values.length === 0) return null;
  var cols = result[0].columns;
  var row = result[0].values[0];
  var obj = {};
  cols.forEach(function (c, i) { obj[c] = row[i]; });
  return obj;
}

function getSpindleConfigByCount(count) {
  var result = db.exec("SELECT * FROM spindle_configs WHERE spindle_count = ?", [count]);
  if (result.length === 0 || result[0].values.length === 0) return null;
  var cols = result[0].columns;
  var row = result[0].values[0];
  var obj = {};
  cols.forEach(function (c, i) { obj[c] = row[i]; });
  return obj;
}

function deleteSpindleConfig(id) {
  db.run("DELETE FROM spindle_configs WHERE id = ?", [id]);
  db.run("DELETE FROM config_distribution_analysis WHERE config_id = ?", [id]);
  saveDb();
}

function saveDistributionAnalysis(analysis) {
  db.run(
    "INSERT INTO config_distribution_analysis (config_id, analysis_type, metric_name, min_val, max_val, mean_val, median_val, std_val, cv_val, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [
      analysis.config_id,
      analysis.analysis_type,
      analysis.metric_name,
      analysis.min_val,
      analysis.max_val,
      analysis.mean_val,
      analysis.median_val,
      analysis.std_val,
      analysis.cv_val,
      analysis.data_json || '',
    ]
  );
  var result = db.exec("SELECT last_insert_rowid() as id");
  var id = result.length > 0 ? result[0].values[0][0] : null;
  saveDb();
  return id;
}

function getDistributionAnalysisByConfigId(configId) {
  var result = db.exec("SELECT * FROM config_distribution_analysis WHERE config_id = ? ORDER BY created_at DESC", [configId]);
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getDistributionAnalysis() {
  var result = db.exec("SELECT * FROM config_distribution_analysis ORDER BY created_at DESC");
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getDistributionComparison(configIds) {
  var placeholders = configIds.map(function () { return "?"; }).join(",");
  var query = "SELECT * FROM spindle_configs WHERE id IN (" + placeholders + ") ORDER BY spindle_count ASC";
  var result = db.exec(query, configIds);
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function seedAncientData() {
  var existingMats = db.exec("SELECT COUNT(*) FROM ancient_materials");
  if (existingMats.length > 0 && existingMats[0].values[0][0] > 0) return;

  var materials = [
    { code: "hemp", name: "麻", era: "先秦", description: "大麻苎麻为主，古代最常用纺织原料", twist_factor: 1.0, production_factor: 1.0, fiber_length_mm: 25, fiber_diameter_um: 20, optimal_twist_range: "15-20", color_hex: "#c8b878", source: "《天工开物》" },
    { code: "silk", name: "丝", era: "商周", description: "蚕丝纺织，中国独有高级原料", twist_factor: 1.3, production_factor: 0.7, fiber_length_mm: 800, fiber_diameter_um: 12, optimal_twist_range: "20-28", color_hex: "#f0e0c0", source: "《蚕书》" },
    { code: "cotton", name: "棉", era: "宋元", description: "棉花纺纱，宋元后普及", twist_factor: 0.9, production_factor: 1.2, fiber_length_mm: 30, fiber_diameter_um: 18, optimal_twist_range: "14-18", color_hex: "#e8e0d8", source: "《农书》" },
    { code: "wool", name: "毛", era: "上古", description: "羊毛纺织，北方游牧民族主要原料", twist_factor: 0.8, production_factor: 0.9, fiber_length_mm: 60, fiber_diameter_um: 25, optimal_twist_range: "12-16", color_hex: "#d0c0a0", source: "《齐民要术》" },
  ];

  for (var i = 0; i < materials.length; i++) {
    var m = materials[i];
    db.run(
      "INSERT OR IGNORE INTO ancient_materials (code, name, era, description, twist_factor, production_factor, fiber_length_mm, fiber_diameter_um, optimal_twist_range, color_hex, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [m.code, m.name, m.era, m.description, m.twist_factor, m.production_factor, m.fiber_length_mm, m.fiber_diameter_um, m.optimal_twist_range, m.color_hex, m.source]
    );
  }

  var crafts = [
    { code: "water_wheel", name: "水转大纺车", era: "元代", description: "以水力驱动的大型多锭纺车，可同时纺32锭", power_source: "水力", max_spindle_count: 32, typical_transmission_ratio: 3.5, typical_efficiency: 0.4, historical_reference: "王祯《农书》" },
    { code: "foot_spinning", name: "脚踏纺车", era: "宋代", description: "脚踏驱动的纺车，可纺3-5锭", power_source: "脚踏", max_spindle_count: 5, typical_transmission_ratio: 2.0, typical_efficiency: 0.3, historical_reference: "《耕织图》" },
    { code: "hand_spinning", name: "手摇纺车", era: "先秦", description: "手摇单锭纺车，最古老的纺纱工具", power_source: "手摇", max_spindle_count: 1, typical_transmission_ratio: 1.0, typical_efficiency: 0.2, historical_reference: "《诗经》" },
    { code: "multi_spindle_wheel", name: "多锭大纺车", era: "明代", description: "人力驱动改良版大纺车", power_source: "人力", max_spindle_count: 16, typical_transmission_ratio: 2.8, typical_efficiency: 0.35, historical_reference: "《天工开物》" },
  ];

  for (var j = 0; j < crafts.length; j++) {
    var c = crafts[j];
    db.run(
      "INSERT OR IGNORE INTO ancient_crafts (code, name, era, description, power_source, max_spindle_count, typical_transmission_ratio, typical_efficiency, historical_reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [c.code, c.name, c.era, c.description, c.power_source, c.max_spindle_count, c.typical_transmission_ratio, c.typical_efficiency, c.historical_reference]
    );
  }

  var benchmarks = [
    { craft: "water_wheel", material: "hemp", count: 32, prod: 0.24, total: 7.62, twist: 17.4, source: "《农书》记载", notes: "水力充足32锭全开" },
    { craft: "water_wheel", material: "hemp", count: 16, prod: 0.31, total: 4.98, twist: 17.4, source: "推算", notes: "中等规模" },
    { craft: "water_wheel", material: "silk", count: 8, prod: 0.24, total: 1.93, twist: 22.6, source: "《蚕书》推算", notes: "丝线需更高捻度" },
    { craft: "water_wheel", material: "cotton", count: 24, prod: 0.34, total: 7.94, twist: 15.7, source: "推算", notes: "棉纤维较易纺" },
    { craft: "foot_spinning", material: "hemp", count: 3, prod: 0.15, total: 0.46, twist: 18.0, source: "《耕织图》", notes: "脚踏三锭" },
    { craft: "hand_spinning", material: "hemp", count: 1, prod: 0.05, total: 0.05, twist: 20.0, source: "传统经验", notes: "手摇单锭极慢" },
  ];

  for (var k = 0; k < benchmarks.length; k++) {
    var b = benchmarks[k];
    db.run(
      "INSERT INTO production_benchmarks (craft_code, material_code, spindle_count, production_per_spindle, total_production_rate, avg_twist, benchmark_source, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [b.craft, b.material, b.count, b.prod, b.total, b.twist, b.source, b.notes]
    );
  }

  saveDb();
}

function getAncientMaterials() {
  var result = db.exec("SELECT * FROM ancient_materials ORDER BY id ASC");
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getAncientCrafts() {
  var result = db.exec("SELECT * FROM ancient_crafts ORDER BY id ASC");
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getProductionBenchmarks(craftCode, materialCode) {
  var query = "SELECT * FROM production_benchmarks";
  var params = [];
  var conditions = [];
  if (craftCode) { conditions.push("craft_code = ?"); params.push(craftCode); }
  if (materialCode) { conditions.push("material_code = ?"); params.push(materialCode); }
  if (conditions.length > 0) query += " WHERE " + conditions.join(" AND ");
  query += " ORDER BY spindle_count ASC";
  var result = db.exec(query, params);
  if (result.length === 0) return [];
  var cols = result[0].columns;
  return result[0].values.map(function (row) {
    var obj = {};
    cols.forEach(function (c, i) { obj[c] = row[i]; });
    return obj;
  });
}

function getProductionAnalysis(craftCode, materialCode) {
  var benchmarks = getProductionBenchmarks(craftCode, materialCode);
  if (benchmarks.length === 0) return { benchmarks: [], efficiencyCurve: [], scalability: {} };

  var maxProd = 0;
  var maxTotal = 0;
  for (var i = 0; i < benchmarks.length; i++) {
    if (benchmarks[i].production_per_spindle > maxProd) maxProd = benchmarks[i].production_per_spindle;
    if (benchmarks[i].total_production_rate > maxTotal) maxTotal = benchmarks[i].total_production_rate;
  }

  var efficiencyCurve = benchmarks.map(function (b) {
    return {
      spindleCount: b.spindle_count,
      perSpindleProd: b.production_per_spindle,
      totalProduction: b.total_production_rate,
      avgTwist: b.avg_twist,
      scalability: maxProd > 0 ? b.production_per_spindle / maxProd : 0,
      efficiencyPerSpindle: b.spindle_count > 0 ? b.total_production_rate / b.spindle_count : 0,
    };
  });

  var scalability = {
    optimalSpindleCount: 0,
    maxTotalProduction: maxTotal,
    diminishingReturnsThreshold: 0,
  };
  for (var j = 0; j < efficiencyCurve.length; j++) {
    if (efficiencyCurve[j].totalProduction >= maxTotal * 0.9 && scalability.diminishingReturnsThreshold === 0) {
      scalability.diminishingReturnsThreshold = efficiencyCurve[j].spindleCount;
    }
    if (efficiencyCurve[j].totalProduction === maxTotal) {
      scalability.optimalSpindleCount = efficiencyCurve[j].spindleCount;
    }
  }

  return {
    benchmarks: benchmarks,
    efficiencyCurve: efficiencyCurve,
    scalability: scalability,
  };
}

module.exports = {
  initDatabase,
  getDb,
  saveParams,
  getParams,
  getParamsById,
  deleteParams,
  saveSnapshot,
  getSnapshots,
  getSnapshotsByParamId,
  deleteSnapshot,
  saveSpindleConfig,
  getSpindleConfigs,
  getSpindleConfigById,
  getSpindleConfigByCount,
  deleteSpindleConfig,
  saveDistributionAnalysis,
  getDistributionAnalysis,
  getDistributionAnalysisByConfigId,
  getDistributionComparison,
  getAncientMaterials,
  getAncientCrafts,
  getProductionBenchmarks,
  getProductionAnalysis,
};
