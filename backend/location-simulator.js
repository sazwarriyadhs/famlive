const io = require('socket.io-client');

// Center coordinates: Cimahpar Stoneyard Bogor
const CENTER = {
  lat: -6.595038,
  lng: 106.816635
};

const devices = [
  { device_id: 'device_001', name: 'Ayah', avatar: '👨' },
  { device_id: 'device_002', name: 'Ibu', avatar: '👩' },
  { device_id: 'device_003', name: 'Anak 1', avatar: '👦' },
  { device_id: 'device_004', name: 'Anak 2', avatar: '👧' }
];

// Movement patterns for each device
const movementPatterns = {
  'device_001': { range: 0.005, speed: 3 },
  'device_002': { range: 0.001, speed: 0 },
  'device_003': { range: 0.008, speed: 8 },
  'device_004': { range: 0.003, speed: 2 }
};

let currentPositions = {};
let isConnected = false;
let updateInterval;

function getRandomOffset(range) {
  return (Math.random() - 0.5) * range;
}

function getRandomBattery() {
  return Math.max(15, Math.floor(Math.random() * 100));
}

function calculateNewPosition(deviceId) {
  const pattern = movementPatterns[deviceId];
  if (!currentPositions[deviceId]) {
    currentPositions[deviceId] = {
      lat: CENTER.lat + getRandomOffset(pattern.range),
      lng: CENTER.lng + getRandomOffset(pattern.range)
    };
  } else {
    currentPositions[deviceId].lat += getRandomOffset(pattern.range / 10);
    currentPositions[deviceId].lng += getRandomOffset(pattern.range / 10);
  }
  
  // Ensure positions stay within reasonable range
  currentPositions[deviceId].lat = Math.max(CENTER.lat - 0.01, Math.min(CENTER.lat + 0.01, currentPositions[deviceId].lat));
  currentPositions[deviceId].lng = Math.max(CENTER.lng - 0.01, Math.min(CENTER.lng + 0.01, currentPositions[deviceId].lng));
  
  return currentPositions[deviceId];
}

function simulateLocation(device) {
  if (!isConnected) {
    console.log('❌ Not connected to server, skipping update');
    return;
  }

  const pattern = movementPatterns[device.device_id];
  const position = calculateNewPosition(device.device_id);
  const battery = getRandomBattery();
  
  const locationData = {
    device_id: device.device_id,
    name: device.name,
    latitude: position.lat,
    longitude: position.lng,
    battery: battery,
    speed: Math.max(0, pattern.speed + (Math.random() * 3 - 1.5)),
    accuracy: 10 + Math.random() * 20
  };
  
  console.log(`📍 ${device.name}: ${position.lat.toFixed(6)}, ${position.lng.toFixed(6)} | 🔋 ${battery}% | 🚗 ${locationData.speed.toFixed(1)} km/h`);
  
  socket.emit('location_update', locationData);
}

// Create socket connection
console.log('🔗 Connecting to server...');
const socket = io('http://localhost:5000');

// Socket event handlers
socket.on('connect', () => {
  isConnected = true;
  console.log('✅ Connected to server successfully!');
  console.log('📍 Center location: Cimahpar Stoneyard Bogor');
  console.log('📱 Simulating devices:', devices.map(d => d.name).join(', '));
  console.log('🔄 Starting location simulation...\n');
  
  // Send initial locations
  setTimeout(() => {
    console.log('🚀 Sending initial locations...');
    devices.forEach(device => {
      simulateLocation(device);
    });
    
    // Update locations every 5 seconds
    updateInterval = setInterval(() => {
      console.log('\n--- Update Cycle ---');
      devices.forEach(device => {
        simulateLocation(device);
      });
      console.log('-------------------');
    }, 5000);
  }, 1000);
});

socket.on('connect_error', (error) => {
  isConnected = false;
  console.log('❌ Connection failed:', error.message);
  console.log('💡 Make sure the server is running on http://localhost:5000');
});

socket.on('disconnect', (reason) => {
  isConnected = false;
  console.log('❌ Disconnected from server:', reason);
});

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down simulator...');
  
  if (updateInterval) {
    clearInterval(updateInterval);
  }
  
  console.log('📡 Disconnecting devices from server...');
  devices.forEach(device => {
    if (isConnected) {
      socket.emit('device_disconnect', device.device_id);
    }
    console.log(`❌ Disconnected ${device.name}`);
  });
  
  setTimeout(() => {
    console.log('👋 Simulator stopped');
    process.exit(0);
  }, 1000);
});