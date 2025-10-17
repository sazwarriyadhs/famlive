// ======================
// 🌍 Family Locator Backend (Full Version)
// ======================

require("dotenv").config();
const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const sqlite3 = require("sqlite3").verbose();
const cors = require("cors");
const path = require("path");
const axios = require("axios");

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "http://localhost:3000",
    methods: ["GET", "POST"],
  },
});

// =========================
// ⚙️ ENV CONFIG
// =========================
const OPENWEATHER_API_KEY =
  process.env.OPENWEATHER_API_KEY || "249093513bd0a4332760d92ffdb69dae";
const TOMTOM_API_KEY =
  process.env.TOMTOM_API_KEY || "5Fcj3q7KUlVWligGWPgOSkkoftd3KVj9";

// =========================
// 🔧 MIDDLEWARE & STATIC FILES
// =========================
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/marker", express.static(path.join(__dirname, "public", "marker")));

// =========================
// 💾 DATABASE SETUP
// =========================
const db = new sqlite3.Database("./family_locator.db", (err) => {
  if (err) console.error("Error opening database:", err.message);
  else {
    console.log("Connected to SQLite database.");
    initializeDatabase();
  }
});

function initializeDatabase() {
  db.run(`DROP TABLE IF EXISTS family_members`, (err) => {
    if (err) console.error("Error dropping table:", err);
    else {
      console.log("Dropped existing table");
      createTable();
    }
  });
}

function createTable() {
  const createTableSQL = `
    CREATE TABLE family_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT UNIQUE,
      name TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      battery INTEGER,
      last_update DATETIME DEFAULT CURRENT_TIMESTAMP,
      avatar TEXT,
      is_online BOOLEAN DEFAULT false,
      speed REAL DEFAULT 0,
      accuracy REAL DEFAULT 0,
      address TEXT,
      marker_icon TEXT
    )
  `;
  db.run(createTableSQL, (err) => {
    if (err) console.error("Error creating table:", err);
    else {
      console.log("Family members table created successfully");
      insertSampleData();
    }
  });
}

function insertSampleData() {
  console.log("Inserting sample data...");
  const insertSQL = `
    INSERT INTO family_members 
    (device_id, name, latitude, longitude, battery, avatar, is_online, speed, accuracy, address, marker_icon) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const sampleMembers = [
    [
      "device_001",
      "Azwar Riyadh Subarkah",
      -6.595038,
      106.816635,
      85,
      "👨",
      1,
      5.2,
      15,
      "Cimahpar Stoneyard Bogor",
      "/marker/ayah.png",
    ],
    [
      "device_002",
      "Tri Endah Ariwati",
      -6.5945,
      106.8172,
      92,
      "👩",
      1,
      0,
      10,
      "Jl. Raya Bogor KM 5",
      "/marker/bunda.png",
    ],
    [
      "device_003",
      "Muhammad Deka Mayendra",
      -6.5955,
      106.8158,
      45,
      "👦",
      1,
      8.7,
      20,
      "Sekolah Bogor Raya",
      "/marker/deka.png",
    ],
    [
      "device_004",
      "Kenzo Herjuno Maliq",
      -6.5938,
      106.8161,
      78,
      "👧",
      1,
      2.1,
      25,
      "Taman Cimahpar",
      "/marker/lenzo.png",
    ],
  ];

  sampleMembers.forEach((member) => {
    db.run(insertSQL, member, (err) => {
      if (err) console.error("Error inserting:", err);
      else console.log(`✅ Inserted ${member[1]}`);
    });
  });
}

// =========================
// ⚡ SOCKET.IO HANDLING
// =========================
io.on("connection", (socket) => {
  console.log("🔌 Client connected:", socket.id);

  db.all("SELECT * FROM family_members WHERE is_online = true", (err, rows) => {
    if (!err) socket.emit("initial_locations", rows);
  });

  socket.on("location_update", (data) => {
    const { device_id, latitude, longitude, battery, name, speed, accuracy } =
      data;

    const updateSQL = `
      UPDATE family_members SET 
      latitude=?, longitude=?, battery=?, speed=?, accuracy=?, 
      last_update=CURRENT_TIMESTAMP, is_online=1
      WHERE device_id=?
    `;
    db.run(
      updateSQL,
      [latitude, longitude, battery, speed || 0, accuracy || 0, device_id],
      function (err) {
        if (err) {
          const insertSQL = `
            INSERT INTO family_members 
            (device_id, name, latitude, longitude, battery, avatar, is_online, speed, accuracy, marker_icon)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `;
          db.run(insertSQL, [
            device_id,
            name || "Unknown",
            latitude,
            longitude,
            battery,
            "👤",
            1,
            speed || 0,
            accuracy || 0,
            "/marker/default.png",
          ]);
        }
        broadcastMemberUpdate(device_id);
      }
    );
  });

  socket.on("chat_message", (msg) => {
    console.log("💬 Chat:", msg);
    io.emit("chat_message", msg);
  });

  socket.on("request_road_conditions", async () => {
    try {
      const res = await axios.get(
        `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?key=${TOMTOM_API_KEY}&point=-6.595038,106.816635`
      );

      const currentSpeed = res.data.flowSegmentData.currentSpeed;
      const freeFlow = res.data.flowSegmentData.freeFlowSpeed;
      const jamLevel = currentSpeed / freeFlow;
      let desc = "Lalu lintas lancar 🚗💨";

      if (jamLevel < 0.6) desc = "Kemacetan parah 🚗🚗🚗";
      else if (jamLevel < 0.85) desc = "Lalu lintas padat 🚙🚙";

      io.emit("road_conditions", {
        currentSpeed,
        freeFlow,
        description: desc,
      });
    } catch (err) {
      console.error("Error fetching TomTom traffic:", err.message);
    }
  });

  socket.on("disconnect", () => console.log("❌ Disconnected:", socket.id));
});

function broadcastMemberUpdate(device_id) {
  db.get("SELECT * FROM family_members WHERE device_id = ?", [device_id], (err, row) => {
    if (!err && row) io.emit("location_updated", row);
  });
}

// =========================
// 🌦️ WEATHER ENDPOINT
// =========================
app.get("/api/weather", async (req, res) => {
  try {
    const lat = -6.595038;
    const lon = 106.816635;
    const response = await axios.get(
      `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&lang=id&appid=${OPENWEATHER_API_KEY}`
    );
    const data = response.data;
    res.json({
      city: data.name || "Bogor",
      temp: data.main.temp,
      description: data.weather[0].description,
    });
  } catch (err) {
    console.error("Weather API error:", err.message);
    res.status(500).json({ error: "Gagal mengambil data cuaca" });
  }
});

// =========================
// ✅ API & HEALTH CHECK
// =========================
app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    message: "Family Locator API running",
    time: new Date().toISOString(),
  });
});

// =========================
// 🚀 START SERVER
// =========================
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🌤 Weather API: http://localhost:${PORT}/api/weather`);
  console.log(`🛣️ TomTom traffic: via Socket.IO`);
  console.log(`🖼️ Logo: http://localhost:${PORT}/logo.png`);
});
