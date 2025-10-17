import React, { useEffect, useState, useRef } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import io from "socket.io-client";
import "leaflet/dist/leaflet.css";
import "./App.css";

// Fix for default markers in react-leaflet
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: require('leaflet/dist/images/marker-icon-2x.png'),
  iconUrl: require('leaflet/dist/images/marker-icon.png'),
  shadowUrl: require('leaflet/dist/images/marker-shadow.png'),
});

const socket = io("http://localhost:5000");

// Component untuk mengontrol map view
const MapController = ({ center, zoom }) => {
  const map = useMap();
  
  useEffect(() => {
    if (center) {
      map.setView(center, zoom, {
        animate: true,
        duration: 1
      });
    }
  }, [center, zoom, map]);

  return null;
};

const App = () => {
  const [members, setMembers] = useState([]);
  const [weather, setWeather] = useState(null);
  const [traffic, setTraffic] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [selectedMember, setSelectedMember] = useState(null);
  const [mapCenter, setMapCenter] = useState([-6.595038, 106.816635]);
  const [mapZoom, setMapZoom] = useState(15);
  const chatBoxRef = useRef(null);

  // API Keys
  const OPENWEATHER_API_KEY = "249093513bd0a4332760d92ffdb69dae";
  const TOMTOM_API_KEY = "5Fcj3q7KUlVWligGWPgOSkkoftd3KVj9";

  // Load initial data
  useEffect(() => {
    socket.on("initial_locations", (data) => setMembers(data));
    socket.on("location_updated", (member) => {
      setMembers((prev) =>
        prev.map((m) => (m.device_id === member.device_id ? member : m))
      );
    });
    socket.on("road_conditions", (data) => setTraffic(data));
    socket.on("chat_message", (msg) => {
      setChatMessages((prev) => [...prev, msg]);
      scrollToBottom();
    });

    fetchWeatherData();
    fetchTrafficData();

    const interval = setInterval(() => {
      socket.emit("request_road_conditions");
      fetchWeatherData();
      fetchTrafficData();
    }, 300000); // 5 minutes

    return () => clearInterval(interval);
  }, []);

  // Weather function with OpenWeather API
  const fetchWeatherData = async () => {
    try {
      const lat = -6.595038;
      const lon = 106.816635;
      
      const response = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${OPENWEATHER_API_KEY}&units=metric&lang=id`
      );
      
      if (!response.ok) throw new Error('Weather data fetch failed');
      
      const data = await response.json();
      
      setWeather({
        city: data.name,
        temp: Math.round(data.main.temp),
        feels_like: Math.round(data.main.feels_like),
        humidity: data.main.humidity,
        wind_speed: Math.round(data.wind.speed * 3.6),
        description: data.weather[0].description,
        icon: data.weather[0].icon,
        pressure: data.main.pressure
      });
    } catch (error) {
      console.error("Error fetching weather:", error);
      // Fallback data
      setWeather({
        city: "Bogor",
        temp: 28,
        feels_like: 32,
        humidity: 75,
        wind_speed: 5,
        description: "Berawan",
        icon: "04d"
      });
    }
  };

  // Traffic function with TomTom API
  const fetchTrafficData = async () => {
    try {
      const response = await fetch(
        `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?key=${TOMTOM_API_KEY}&point=-6.595038,106.816635`
      );
      
      if (!response.ok) throw new Error('Traffic data fetch failed');
      
      const data = await response.json();
      const flowData = data.flowSegmentData;
      
      const currentSpeed = flowData.currentSpeed;
      const freeFlowSpeed = flowData.freeFlowSpeed;
      const confidence = flowData.confidence;
      
      let status = "Lancar";
      let statusColor = "green";
      let congestionLevel = (currentSpeed / freeFlowSpeed) * 100;
      
      if (congestionLevel < 40) {
        status = "Macet";
        statusColor = "red";
      } else if (congestionLevel < 70) {
        status = "Sedang";
        statusColor = "orange";
      }
      
      setTraffic({
        status,
        statusColor,
        currentSpeed,
        freeFlowSpeed,
        confidence,
        congestionLevel: Math.round(congestionLevel),
        description: `Kecepatan ${currentSpeed} km/jam (Normal: ${freeFlowSpeed} km/jam)`,
        roads: [
          "Jalan Raya Bogor KM 5",
          "Jalan Jagorawi", 
          "Jalan Merdeka Bogor",
          "Jalan Sudirman Bogor",
          "Jalan Suryakencana"
        ]
      });
    } catch (error) {
      console.error("Error fetching traffic:", error);
      setTraffic({
        status: "Data tidak tersedia",
        statusColor: "gray",
        description: "Sedang memuat data traffic...",
        roads: [
          "Jalan Raya Bogor KM 5",
          "Jalan Jagorawi",
          "Jalan Merdeka Bogor"
        ]
      });
    }
  };

  // Focus ke anggota yang dipilih
  const focusOnMember = (member) => {
    if (member.latitude && member.longitude) {
      setMapCenter([member.latitude, member.longitude]);
      setMapZoom(17);
      setSelectedMember(member);
    }
  };

  // Minta update lokasi via WhatsApp
  const requestLocationUpdate = (member) => {
    const phoneNumber = member.phone || "6281234567890"; // Default number fallback
    const message = `Hai ${getShortName(member.name)}! 📍 Bisa share lokasi terkini kamu? Terima kasih! 😊`;
    
    const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank');
    
    // Tambahkan notifikasi di chat
    const systemMessage = {
      sender: "System",
      text: `📍 Permintaan update lokasi dikirim ke ${getShortName(member.name)}`,
      time: new Date(),
      type: "system"
    };
    setChatMessages(prev => [...prev, systemMessage]);
    scrollToBottom();
  };

  // Chat functions
  const sendChat = (e) => {
    e.preventDefault();
    if (chatInput.trim() && socket) {
      const msg = { 
        sender: "User", 
        text: chatInput, 
        time: new Date(),
        type: "user_message"
      };
      socket.emit("chat_message", msg);
      setChatInput("");
    }
  };

  const scrollToBottom = () => {
    setTimeout(() => {
      if (chatBoxRef.current) {
        chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
      }
    }, 100);
  };

  // Custom icons
  const iconBase = "http://localhost:5000";
  const createIcon = (url) =>
    L.icon({
      iconUrl: iconBase + url,
      iconSize: [48, 48],
      iconAnchor: [24, 48],
      popupAnchor: [0, -40],
    });

  const getIcon = (member) => {
    if (member.marker_icon) return createIcon(member.marker_icon);
    return createIcon("/marker/default.png");
  };

  const getWeatherIcon = (iconCode) => {
    const iconMap = {
      '01d': '☀️', '01n': '🌙', '02d': '⛅', '02n': '☁️',
      '03d': '☁️', '03n': '☁️', '04d': '☁️', '04n': '☁️',
      '09d': '🌧️', '09n': '🌧️', '10d': '🌦️', '10n': '🌦️',
      '11d': '⛈️', '11n': '⛈️', '13d': '❄️', '13n': '❄️',
      '50d': '🌫️', '50n': '🌫️'
    };
    return iconMap[iconCode] || '🌤️';
  };

  const getShortName = (fullName) => {
    return fullName.split(' ')[0];
  };

  const getLastUpdateTime = (lastUpdate) => {
    if (!lastUpdate) return "Tidak diketahui";
    
    const now = new Date();
    const updateTime = new Date(lastUpdate);
    const diffMinutes = Math.floor((now - updateTime) / (1000 * 60));
    
    if (diffMinutes < 1) return "Baru saja";
    if (diffMinutes < 60) return `${diffMinutes} menit lalu`;
    
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours} jam lalu`;
    
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} hari lalu`;
  };

  return (
    <div className="app-container">
      <aside className="sidebar">
        <div className="header">
          <img
            src="http://localhost:5000/logo.png"
            alt="Logo"
            className="logo"
          />
         
        </div>

        {/* Weather Widget */}
        <div className="weather-widget">
          <h4>
            {weather ? getWeatherIcon(weather.icon) : '🌤️'} Cuaca Sekarang
            <button onClick={fetchWeatherData} className="refresh-btn">↻</button>
          </h4>
          {weather ? (
            <div className="weather-content">
              <div className="weather-main">
                <span className="weather-temp">{weather.temp}°C</span>
                <span className="weather-desc">{weather.description}</span>
              </div>
              <div className="weather-details">
                <p><strong>Lokasi:</strong> {weather.city}</p>
                <p><strong>Terasa:</strong> {weather.feels_like}°C</p>
                <p><strong>Kelembaban:</strong> {weather.humidity}%</p>
                <p><strong>Angin:</strong> {weather.wind_speed} km/h</p>
              </div>
            </div>
          ) : (
            <p>Memuat data cuaca...</p>
          )}
        </div>

        {/* Traffic Widget */}
        <div className="traffic-widget">
          <h4>
            🚗 Kondisi Jalan
            <button onClick={fetchTrafficData} className="refresh-btn">↻</button>
          </h4>
          {traffic ? (
            <div className="traffic-content">
              <p>
                <strong>Status:</strong> 
                <span className={`traffic-status ${traffic.statusColor}`}>
                  {traffic.status}
                  {traffic.congestionLevel && ` (${traffic.congestionLevel}%)`}
                </span>
              </p>
              <p><strong>Deskripsi:</strong> {traffic.description}</p>
              <div className="road-list">
                <strong>Jalan terdekat:</strong>
                <ul>
                  {traffic.roads.map((road, index) => (
                    <li key={index}>{road}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <p>Memuat data traffic...</p>
          )}
        </div>

        {/* Family Members */}
        <h3>👨‍👩‍👧‍👦 Anggota Keluarga</h3>
        {members.length === 0 ? (
          <p>Memuat data anggota...</p>
        ) : (
          <div className="members-list">
            {members.map((member) => (
              <div 
                key={member.device_id} 
                className={`member-card ${selectedMember?.device_id === member.device_id ? 'selected' : ''}`}
                onClick={() => focusOnMember(member)}
              >
                <img 
                  src={iconBase + (member.marker_icon || "/marker/default.png")} 
                  alt={member.name}
                  className="member-icon"
                />
                <div className="member-info">
                  <div className="member-header">
                    <strong>{getShortName(member.name)}</strong>
                    <button 
                      className="location-request-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        requestLocationUpdate(member);
                      }}
                      title="Minta update lokasi via WhatsApp"
                    >
                      📍
                    </button>
                  </div>
                  <div className="member-details">
                    <span className={member.is_online ? "online" : "offline"}>
                      {member.is_online ? "🟢 Online" : "🔴 Offline"}
                    </span>
                    <span>🔋 {member.battery}%</span>
                    {member.speed > 0 && <span>🚗 {member.speed} km/h</span>}
                  </div>
                  <div className="member-footer">
                    <small>{member.address || "Lokasi tidak tersedia"}</small>
                    <small className="update-time">
                      {getLastUpdateTime(member.last_update)}
                    </small>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Chat Section */}
        <div className="chat-section">
          <h4>💬 Family Chat</h4>
          <div className="chat-box" ref={chatBoxRef}>
            {chatMessages.length === 0 ? (
              <div className="no-messages">Belum ada pesan. Mulai percakapan!</div>
            ) : (
              chatMessages.map((msg, index) => (
                <div key={index} className={`chat-message ${msg.type === 'system' ? 'system-message' : ''}`}>
                  <div className="message-header">
                    <strong>{msg.sender}</strong>
                    <span className="message-time">
                      {new Date(msg.time).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="message-text">{msg.text}</div>
                </div>
              ))
            )}
          </div>
          <form onSubmit={sendChat} className="chat-form">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ketik pesan untuk keluarga..."
              maxLength={200}
            />
            <button type="submit" disabled={!chatInput.trim()}>
              Kirim
            </button>
          </form>
        </div>
      </aside>

      <main className="map-area">
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          style={{ height: "100vh", width: "100%" }}
          scrollWheelZoom={true}
        >
          <MapController center={mapCenter} zoom={mapZoom} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/">OSM</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {members.map((member) => (
            <Marker 
              key={member.device_id} 
              position={[member.latitude, member.longitude]} 
              icon={getIcon(member)}
              eventHandlers={{
                click: () => setSelectedMember(member),
              }}
            >
              <Popup>
                <div className="popup-content">
                  <h3>{member.name}</h3>
                  <p><strong>Status:</strong> {member.is_online ? "🟢 Online" : "🔴 Offline"}</p>
                  <p><strong>Baterai:</strong> {member.battery}%</p>
                  <p><strong>Kecepatan:</strong> {member.speed?.toFixed(1) || 0} km/h</p>
                  <p><strong>Alamat:</strong> {member.address || "-"}</p>
                  <p><strong>Terakhir Update:</strong> {getLastUpdateTime(member.last_update)}</p>
                  
                  <div className="popup-actions">
                    <button 
                      className="whatsapp-btn"
                      onClick={() => requestLocationUpdate(member)}
                    >
                      📍 Minta Update Lokasi via WhatsApp
                    </button>
                  </div>
                  
                  {weather && (
                    <div className="popup-weather">
                      <hr />
                      <p><strong>Cuaca Saat Ini:</strong></p>
                      <p>{getWeatherIcon(weather.icon)} {weather.temp}°C, {weather.description}</p>
                    </div>
                  )}
                  
                  {traffic && (
                    <div className="popup-traffic">
                      <hr />
                      <p><strong>Kondisi Jalan:</strong></p>
                      <p>🚗 {traffic.status} - {traffic.description}</p>
                    </div>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </main>
    </div>
  );
};

export default App;