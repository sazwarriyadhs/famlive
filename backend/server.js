// ======================
// 🌍 Family Locator Backend (Updated Version)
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
  // Buat tabel untuk menyimpan history lokasi WhatsApp
  const createLocationHistorySQL = `
    CREATE TABLE IF NOT EXISTS location_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT,
      name TEXT,
      latitude REAL,
      longitude REAL,
      address TEXT,
      accuracy REAL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      source TEXT DEFAULT 'whatsapp',
      FOREIGN KEY (device_id) REFERENCES family_members (device_id)
    )
  `;
  
  db.run(createLocationHistorySQL, (err) => {
    if (err) console.error("Error creating location_history table:", err);
    else console.log("Location history table ready");
  });

  // Tabel family_members tetap sama
  const createFamilyMembersSQL = `
    CREATE TABLE IF NOT EXISTS family_members (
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
      marker_icon TEXT,
      phone TEXT,
      last_whatsapp_update DATETIME
    )
  `;
  
  db.run(createFamilyMembersSQL, (err) => {
    if (err) console.error("Error creating family_members table:", err);
    else {
      console.log("Family members table ready");
      insertSampleData();
    }
  });
}

function insertSampleData() {
  console.log("Inserting sample data...");
  const insertSQL = `
    INSERT OR REPLACE INTO family_members 
    (device_id, name, latitude, longitude, battery, avatar, is_online, speed, accuracy, address, marker_icon, phone) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      "6281944362102"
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
      "6285954749762"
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
      "6285810601003"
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
      "6287835313419"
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
// 📍 WHATSAPP LOCATION ENDPOINTS
// =========================

// Endpoint untuk menerima lokasi dari WhatsApp
app.post("/api/whatsapp-location", async (req, res) => {
  try {
    const { phone, latitude, longitude, address, name, accuracy = 0 } = req.body;
    
    console.log(`📍 WhatsApp location received from ${name || phone}:`, { latitude, longitude, address });

    if (!phone || !latitude || !longitude) {
      return res.status(400).json({ error: "Phone, latitude, and longitude are required" });
    }

    // Cari member berdasarkan nomor WhatsApp
    const member = await findMemberByPhone(phone);
    
    if (!member) {
      return res.status(404).json({ error: "Family member not found for this phone number" });
    }

    // Update lokasi member
    const updateSQL = `
      UPDATE family_members SET 
      latitude = ?, longitude = ?, address = ?, accuracy = ?,
      last_update = CURRENT_TIMESTAMP, last_whatsapp_update = CURRENT_TIMESTAMP,
      is_online = 1
      WHERE device_id = ?
    `;

    db.run(updateSQL, [latitude, longitude, address || member.address, accuracy, member.device_id], function(err) {
      if (err) {
        console.error("Error updating location:", err);
        return res.status(500).json({ error: "Failed to update location" });
      }

      // Simpan ke history
      const historySQL = `
        INSERT INTO location_history (device_id, name, latitude, longitude, address, accuracy, source)
        VALUES (?, ?, ?, ?, ?, ?, 'whatsapp')
      `;
      
      db.run(historySQL, [member.device_id, member.name, latitude, longitude, address, accuracy], function(err) {
        if (err) console.error("Error saving to history:", err);
      });

      // Broadcast update ke semua client
      broadcastMemberUpdate(member.device_id);
      
      res.json({ 
        success: true, 
        message: "Location updated successfully",
        member: {
          name: member.name,
          latitude,
          longitude,
          address,
          timestamp: new Date().toISOString()
        }
      });
    });

  } catch (error) {
    console.error("Error in whatsapp-location endpoint:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Endpoint untuk mendapatkan history lokasi
app.get("/api/location-history/:device_id", (req, res) => {
  const { device_id } = req.params;
  
  const sql = `
    SELECT * FROM location_history 
    WHERE device_id = ? 
    ORDER BY timestamp DESC 
    LIMIT 50
  `;
  
  db.all(sql, [device_id], (err, rows) => {
    if (err) {
      console.error("Error fetching location history:", err);
      return res.status(500).json({ error: "Failed to fetch location history" });
    }
    res.json(rows);
  });
});

// Endpoint untuk mendapatkan semua lokasi terbaru
app.get("/api/current-locations", (req, res) => {
  const sql = `
    SELECT * FROM family_members 
    WHERE latitude IS NOT NULL AND longitude IS NOT NULL
    ORDER BY last_update DESC
  `;
  
  db.all(sql, [], (err, rows) => {
    if (err) {
      console.error("Error fetching current locations:", err);
      return res.status(500).json({ error: "Failed to fetch locations" });
    }
    res.json(rows);
  });
});

// Helper function untuk mencari member by phone
function findMemberByPhone(phone) {
  return new Promise((resolve, reject) => {
    const sql = `SELECT * FROM family_members WHERE phone = ?`;
    db.get(sql, [phone], (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

// =========================
// ⚡ SOCKET.IO HANDLING
// =========================
io.on("connection", (socket) => {
  console.log("🔌 Client connected:", socket.id);

  // Kirim data lokasi awal
  db.all("SELECT * FROM family_members WHERE is_online = true", (err, rows) => {
    if (!err) socket.emit("initial_locations", rows);
  });

  socket.on("location_update", (data) => {
    const { device_id, latitude, longitude, battery, name, speed, accuracy } = data;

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
          // Insert new member jika tidak ada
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
    if (!err && row) {
      io.emit("location_updated", row);
      console.log(`📍 Broadcast location update for ${row.name}`);
    }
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
  console.log(`📍 WhatsApp Location: POST http://localhost:${PORT}/api/whatsapp-location`);
  console.log(`🌤 Weather API: http://localhost:${PORT}/api/weather`);
  console.log(`🗺 Current Locations: http://localhost:${PORT}/api/current-locations`);
});