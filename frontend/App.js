import React, { useState, useEffect, useRef } from 'react';
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import OSM from 'ol/source/OSM';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import { fromLonLat, toLonLat } from 'ol/proj';
import { Style, Icon, Text, Fill, Stroke, Circle } from 'ol/style';
import { io } from 'socket.io-client';
import './App.css';

const CENTER_COORDINATES = fromLonLat([106.816635, -6.595038]);

function App() {
  const mapRef = useRef();
  const [map, setMap] = useState(null);
  const [membersSource] = useState(new VectorSource());
  const [familyMembers, setFamilyMembers] = useState([]);
  const [socket, setSocket] = useState(null);
  const [selectedMember, setSelectedMember] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);

  // Check screen size on load and resize
  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth < 768) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);
    
    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);

  // Initialize map and socket
  useEffect(() => {
    // Initialize socket connection
    const newSocket = io('http://localhost:5000');
    setSocket(newSocket);

    // Initialize map
    const initialMap = new Map({
      target: mapRef.current,
      layers: [
        new TileLayer({
          source: new OSM()
        })
      ],
      view: new View({
        center: CENTER_COORDINATES,
        zoom: 16
      })
    });

    // Add vector layer for members
    const membersLayer = new VectorLayer({ 
      source: membersSource,
      zIndex: 100
    });

    initialMap.addLayer(membersLayer);

    // Add click handler for member selection
    initialMap.on('click', (evt) => {
      const feature = initialMap.forEachFeatureAtPixel(evt.pixel, (feature) => feature);
      if (feature && feature.get('type') === 'member') {
        const deviceId = feature.get('device_id');
        const member = familyMembers.find(m => m.device_id === deviceId);
        setSelectedMember(member);
        if (isMobile) {
          setSidebarOpen(false);
        }
      } else {
        setSelectedMember(null);
      }
    });

    setMap(initialMap);

    return () => {
      newSocket.close();
      initialMap.setTarget(null);
    };
  }, []);

  // Socket event listeners
  useEffect(() => {
    if (!socket) return;

    socket.on('initial_locations', (members) => {
      console.log('Initial locations received:', members);
      setFamilyMembers(members);
      addMarkersToMap(members);
    });

    socket.on('location_updated', (member) => {
      console.log('Location updated:', member.name);
      setFamilyMembers(prev => {
        const existingIndex = prev.findIndex(m => m.device_id === member.device_id);
        if (existingIndex >= 0) {
          const newMembers = [...prev];
          newMembers[existingIndex] = member;
          return newMembers;
        } else {
          return [...prev, member];
        }
      });
      updateMarkerOnMap(member);
    });

    socket.on('device_offline', (device_id) => {
      setFamilyMembers(prev => prev.map(member => 
        member.device_id === device_id ? { ...member, is_online: false } : member
      ));
      updateMarkerStatus(device_id, false);
    });

    return () => {
      socket.off('initial_locations');
      socket.off('location_updated');
      socket.off('device_offline');
    };
  }, [socket, familyMembers]);

  // Map marker functions
  const addMarkersToMap = (members) => {
    membersSource.clear();
    members.forEach(member => {
      addMarkerToMap(member);
    });
  };

  const addMarkerToMap = (member) => {
    if (!member.latitude || !member.longitude) return;

    const coordinates = fromLonLat([member.longitude, member.latitude]);
    
    const feature = new Feature({
      geometry: new Point(coordinates),
      device_id: member.device_id,
      name: member.name,
      battery: member.battery,
      type: 'member'
    });

    feature.setStyle(createMemberStyle(member));
    membersSource.addFeature(feature);
  };

  const updateMarkerOnMap = (member) => {
    const features = membersSource.getFeatures();
    const existingFeature = features.find(f => f.get('device_id') === member.device_id);
    
    if (existingFeature) {
      membersSource.removeFeature(existingFeature);
    }
    
    addMarkerToMap(member);
  };

  const updateMarkerStatus = (device_id, isOnline) => {
    const features = membersSource.getFeatures();
    const feature = features.find(f => f.get('device_id') === device_id);
    
    if (feature) {
      const member = familyMembers.find(m => m.device_id === device_id);
      if (member) {
        feature.setStyle(createMemberStyle({ ...member, is_online: isOnline }));
      }
    }
  };

  // Style functions
  const createMemberStyle = (member) => {
    const batteryColor = getBatteryColor(member.battery);
    const statusColor = member.is_online ? batteryColor : '#9E9E9E';
    
    return new Style({
      image: new Circle({
        radius: isMobile ? 8 : 10,
        fill: new Fill({ color: statusColor }),
        stroke: new Stroke({ color: '#fff', width: 2 })
      }),
      text: new Text({
        text: member.avatar || '👤',
        offsetY: -2,
        font: isMobile ? 'bold 10px Arial' : 'bold 12px Arial',
        fill: new Fill({ color: '#fff' })
      })
    });
  };

  // Utility functions
  const getBatteryColor = (battery) => {
    if (battery > 70) return '#4CAF50';
    if (battery > 30) return '#FF9800';
    return '#F44336';
  };

  const formatLastUpdate = (timestamp) => {
    if (!timestamp) return 'Unknown';
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins < 1) return 'Baru saja';
    if (diffMins < 60) return `${diffMins} menit lalu`;
    if (diffMins < 1440) return `${Math.floor(diffMins / 60)} jam lalu`;
    return `${Math.floor(diffMins / 1440)} hari lalu`;
  };

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  const focusOnMember = (member) => {
    setSelectedMember(member);
    if (map && member.latitude && member.longitude) {
      const coordinates = fromLonLat([member.longitude, member.latitude]);
      map.getView().animate({
        center: coordinates,
        zoom: 17,
        duration: 500
      });
    }
    if (isMobile) {
      setSidebarOpen(false);
    }
  };

  return (
    <div className="app">
      {/* Mobile Header */}
      {isMobile && (
        <div className="mobile-header">
          <button className="menu-toggle" onClick={toggleSidebar}>
            ☰
          </button>
          <h2 className="mobile-title">Family Locator</h2>
          <div className="online-count">
            {familyMembers.filter(m => m.is_online).length}/{familyMembers.length}
          </div>
        </div>
      )}

      {/* Sidebar */}
      <div className={`sidebar ${sidebarOpen ? 'open' : 'closed'} ${isMobile ? 'mobile' : ''}`}>
        <div className="sidebar-header">
          {isMobile && (
            <button className="close-sidebar" onClick={toggleSidebar}>
              ×
            </button>
          )}
          <h2>👨‍👩‍👧‍👦 Family Locator</h2>
          <p>Realtime location tracking</p>
        </div>
        
        <div className="members-list">
          {familyMembers.map(member => (
            <div 
              key={member.device_id} 
              className={`member-card ${member.is_online ? 'online' : 'offline'} ${selectedMember?.device_id === member.device_id ? 'selected' : ''}`}
              onClick={() => focusOnMember(member)}
            >
              <div className="member-avatar">
                {member.avatar || '👤'}
              </div>
              
              <div className="member-info">
                <div className="member-name">
                  {member.name}
                  <span className={`status-dot ${member.is_online ? 'online' : 'offline'}`}></span>
                </div>
                
                <div className="member-details">
                  <div className="battery-info">
                    <span className="battery-icon">🔋</span>
                    <span 
                      className="battery-percent" 
                      style={{ color: getBatteryColor(member.battery) }}
                    >
                      {member.battery}%
                    </span>
                  </div>
                  
                  <div className="last-update">
                    {formatLastUpdate(member.last_update)}
                  </div>
                </div>
                
                {member.speed > 0 && (
                  <div className="speed-info">
                    <span className="speed-icon">🚗</span>
                    {member.speed.toFixed(1)} km/h
                  </div>
                )}
                
                {member.latitude && member.longitude && (
                  <div className="coordinates">
                    {member.latitude.toFixed(6)}, {member.longitude.toFixed(6)}
                  </div>
                )}
              </div>
            </div>
          ))}
          
          {familyMembers.length === 0 && (
            <div className="no-members">
              <p>Tidak ada anggota keluarga online</p>
              <p className="hint">Mulai simulator untuk melihat anggota</p>
            </div>
          )}
        </div>
        
        <div className="sidebar-footer">
          <p>📍 Cimahpar Stoneyard Bogor</p>
          <p>Online: {familyMembers.filter(m => m.is_online).length}/{familyMembers.length}</p>
        </div>
      </div>
      
      {/* Map Container */}
      <div 
        ref={mapRef} 
        className={`map-container ${!sidebarOpen && isMobile ? 'fullscreen' : ''}`}
      ></div>

      {/* Mobile Floating Action Button */}
      {isMobile && !sidebarOpen && (
        <button className="fab" onClick={toggleSidebar}>
          👥
        </button>
      )}

      {/* Selected Member Popup */}
      {selectedMember && (
        <div className={`member-popup ${isMobile ? 'mobile' : ''}`}>
          <div className="popup-header">
            <h3>{selectedMember.name}</h3>
            <button onClick={() => setSelectedMember(null)}>×</button>
          </div>
          <div className="popup-content">
            <div className="popup-avatar">
              {selectedMember.avatar || '👤'}
            </div>
            <div className="popup-details">
              <p><strong>Status:</strong> 
                <span className={`status ${selectedMember.is_online ? 'online' : 'offline'}`}>
                  {selectedMember.is_online ? 'Online' : 'Offline'}
                </span>
              </p>
              <p><strong>Battery:</strong> 
                <span style={{ color: getBatteryColor(selectedMember.battery) }}>
                  {selectedMember.battery}%
                </span>
              </p>
              <p><strong>Last Update:</strong> {formatLastUpdate(selectedMember.last_update)}</p>
              {selectedMember.speed > 0 && (
                <p><strong>Speed:</strong> {selectedMember.speed.toFixed(1)} km/h</p>
              )}
              {selectedMember.address && (
                <p><strong>Address:</strong> {selectedMember.address}</p>
              )}
            </div>
          </div>
          {isMobile && (
            <div className="popup-actions">
              <button onClick={() => setSelectedMember(null)} className="close-btn">
                Tutup
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;