// App.js - Updated untuk handle WhatsApp locations
import React, { useEffect, useState, useRef } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import io from "socket.io-client";
import "leaflet/dist/leaflet.css";
import "./App.css";

// Fix for default markers
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: require('leaflet/dist/images/marker-icon-2x.png'),
  iconUrl: require('leaflet/dist/images/marker-icon.png'),
  shadowUrl: require('leaflet/dist/images/marker-shadow.png'),
});

const socket = io("http://localhost:5000");

// WhatsApp numbers
const WHATSAPP_NUMBERS = {
  "Azwar Riyadh Subarkah": "6281944362102",
  "Tri Endah Ariwati": "6285954749762", 
  "Muhammad Deka Mayendra": "6285810601003",
  "Kenzo Herjuno Maliq": "6287835313419"
};

const MapController = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.setView(center, zoom, { animate: true, duration: 1 });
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
  const [locationHistory, setLocationHistory] = useState({});
  const chatBoxRef = useRef(null);

  useEffect(() => {
    socket.on("initial_locations", (data) => {
      console.log("📍 Initial locations received:", data);
      const membersWithWhatsApp = data.map(member => ({
        ...member,
        phone: WHATSAPP_NUMBERS[member.name]
      }));
      setMembers(membersWithWhatsApp);
      
      // Load location history untuk setiap member
      data.forEach(member => {
        if (member.device_id) {
          fetchLocationHistory(member.device_id);
        }
      });
    });

    socket.on("location_updated", (member) => {
      console.log("🔄 Location updated:", member.name);
      const memberWithWhatsApp = {
        ...member,
        phone: WHATSAPP_NUMBERS[member.name]
      };
      
      setMembers(prev => 
        prev.map(m => m.device_id === member.device_id ? memberWithWhatsApp : m)
      );
      
      // Add notification for WhatsApp updates
      if (member.last_whatsapp_update) {
        const systemMessage = {
          sender: "System",
          text: `📍 ${member.name} baru saja mengupdate lokasi via WhatsApp`,
          time: new Date(),
          type: "system"
        };
        setChatMessages(prev => [...prev, systemMessage]);
        scrollToBottom();
      }
    });

    socket.on("road_conditions", (data) => setTraffic(data));
    socket.on("chat_message", (msg) => {
      setChatMessages(prev => [...prev, msg]);
      scrollToBottom();
    });

    fetchWeatherData();
    socket.emit("request_road_conditions");

    return () => {
      socket.off("initial_locations");
      socket.off("location_updated");
      socket.off("road_conditions");
      socket.off("chat_message");
    };
  }, []);

  // Fetch location history untuk member
  const fetchLocationHistory = async (deviceId) => {
    try {
      const response = await fetch(`http://localhost:5000/api/location-history/${deviceId}`);
      const history = await response.json();
      setLocationHistory(prev => ({
        ...prev,
        [deviceId]: history
      }));
    } catch (error) {
      console.error("Error fetching location history:", error);
    }
  };

  const fetchWeatherData = async () => {
    try {
      const response = await fetch("http://localhost:5000/api/weather");
      const data = await response.json();
      setWeather(data);
    } catch (error) {
      console.error("Error fetching weather:", error);
      setWeather({ city: "Bogor", temp: 28, description: "Berawan" });
    }
  };

  const focusOnMember = (member) => {
    if (member.latitude && member.longitude) {
      setMapCenter([member.latitude, member.longitude]);
      setMapZoom(17);
      setSelectedMember(member);
    }
  };

  const requestLocationUpdate = (member) => {
    const phoneNumber = member.phone || WHATSAPP_NUMBERS[member.name];
    if (!phoneNumber) {
      alert(`Nomor WhatsApp untuk ${member.name} tidak tersedia`);
      return;
    }

    const message = `Hai ${getShortName(member.name)}! 📍\n\nBisa share lokasi terkini kamu via WhatsApp? \nKlik tombol attachment → Location → Share your current location\n\nTerima kasih! 😊\n\n*Pesan otomatis dari Family Tracker*`;
    
    const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank');
    
    const systemMessage = {
      sender: "System",
      text: `📍 Permintaan update lokasi dikirim ke ${getShortName(member.name)}`,
      time: new Date(),
      type: "system"
    };
    setChatMessages(prev => [...prev, systemMessage]);
    scrollToBottom();
  };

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

  const iconBase = "http://localhost:5000";
  const createCustomIcon = (iconUrl, isWhatsAppUpdate = false) => {
    return L.icon({
      iconUrl: iconBase + iconUrl,
      iconSize: [40, 40],
      iconAnchor: [20, 40],
      popupAnchor: [0, -35],
      className: isWhatsAppUpdate ? 'whatsapp-marker' : ''
    });
  };

  const getIcon = (member) => {
    const isRecentWhatsApp = member.last_whatsapp_update && 
      (new Date() - new Date(member.last_whatsapp_update)) < 3600000; // Dalam 1 jam
    
    if (member.marker_icon) {
      return createCustomIcon(member.marker_icon, isRecentWhatsApp);
    }
    return createCustomIcon("/marker/default.png", isRecentWhatsApp);
  };

  const getWeatherIcon = (description) => {
    if (description?.includes('cerah')) return '☀️';
    if (description?.includes('mendung')) return '☁️';
    if (description?.includes('hujan')) return '🌧️';
    return '🌤️';
  };

  const getShortName = (fullName) => fullName.split(' ')[0];

  const getLastUpdateTime = (lastUpdate) => {
    if (!lastUpdate) return "Tidak diketahui";
    const now = new Date();
    const updateTime = new Date(lastUpdate);
    const diffMinutes = Math.floor((now - updateTime) / (1000 * 60));
    if (diffMinutes < 1) return "Baru saja";
    if (diffMinutes < 60) return `${diffMinutes} menit lalu`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours} jam lalu`;
    return `${Math.floor(diffHours / 24)} hari lalu`;
  };

  const getBatteryColor = (battery) => {
    if (battery > 70) return '#4CAF50';
    if (battery > 30) return '#FF9800';
    return '#F44336';
  };

  return (
    <div className="app-container">
      <aside className="sidebar">
        <div className="header">
          <img src="http://localhost:5000/logo.png" alt="Logo" className="logo" />
          <h2>Family Live Tracker</h2>
        </div>

        {/* Weather Widget */}
        <div className="weather-widget">
          <h4>
            {weather ? getWeatherIcon(weather.description) : '🌤️'} Cuaca Sekarang
            <button onClick={fetchWeatherData} className="refresh-btn">↻</button>
          </h4>
          {weather ? (
            <div className="weather-content">
              <div className="weather-main">
                <span className="weather-temp">{Math.round(weather.temp)}°C</span>
                <span className="weather-desc">{weather.description}</span>
              </div>
              <div className="weather-details">
                <p><strong>Lokasi:</strong> {weather.city}</p>
              </div>
            </div>
          ) : (
            <p>Memuat data cuaca...</p>
          )}
        </div>

        {/* Traffic Widget */}
        {traffic && (
          <div className="traffic-widget">
            <h4>🚗 Kondisi Jalan</h4>
            <div className="traffic-content">
              <p><strong>Status:</strong> {traffic.description}</p>
              {traffic.currentSpeed && (
                <p><strong>Kecepatan:</strong> {traffic.currentSpeed} km/jam</p>
              )}
            </div>
          </div>
        )}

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
                  src={`http://localhost:5000${member.marker_icon || "/marker/default.png"}`} 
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
                    <span style={{ color: getBatteryColor(member.battery) }}>
                      🔋 {member.battery}%
                    </span>
                    {member.speed > 0 && <span>🚗 {member.speed} km/h</span>}
                  </div>
                  <div className="member-footer">
                    <small>{member.address || "Lokasi tidak tersedia"}</small>
                    <small className="update-time">
                      {getLastUpdateTime(member.last_update)}
                      {member.last_whatsapp_update && " 📍"}
                    </small>
                  </div>
                  {member.phone && (
                    <div className="whatsapp-info">
                      <small>📱 {member.phone}</small>
                    </div>
                  )}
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
          
          {/* Render markers untuk setiap anggota */}
          {members.filter(member => member.latitude && member.longitude).map((member) => (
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
                  <p><strong>Baterai:</strong> <span style={{ color: getBatteryColor(member.battery) }}>{member.battery}%</span></p>
                  <p><strong>Kecepatan:</strong> {member.speed?.toFixed(1) || 0} km/h</p>
                  <p><strong>Alamat:</strong> {member.address || "-"}</p>
                  <p><strong>Update Terakhir:</strong> {getLastUpdateTime(member.last_update)}</p>
                  
                  {member.last_whatsapp_update && (
                    <p><strong>WhatsApp Update:</strong> {getLastUpdateTime(member.last_whatsapp_update)}</p>
                  )}
                  
                  {member.phone && (
                    <div className="popup-phone">
                      <p><strong>WhatsApp:</strong> {member.phone}</p>
                    </div>
                  )}
                  
                  <div className="popup-actions">
                    <button 
                      className="whatsapp-btn"
                      onClick={() => requestLocationUpdate(member)}
                    >
                      📍 Minta Update Lokasi via WhatsApp
                    </button>
                  </div>
                  
                  {locationHistory[member.device_id] && locationHistory[member.device_id].length > 0 && (
                    <div className="location-history">
                      <hr />
                      <p><strong>Riwayat Lokasi:</strong></p>
                      <div className="history-list">
                        {locationHistory[member.device_id].slice(0, 3).map((history, index) => (
                          <div key={index} className="history-item">
                            <small>
                              {new Date(history.timestamp).toLocaleTimeString()} - 
                              {history.address || `${history.latitude.toFixed(4)}, ${history.longitude.toFixed(4)}`}
                            </small>
                          </div>
                        ))}
                      </div>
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