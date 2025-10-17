import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  TextInput,
  Alert,
  Linking,
  StatusBar,
  Dimensions,
  RefreshControl,
  SafeAreaView
} from 'react-native';
import MapView, { Marker, Callout, PROVIDER_GOOGLE } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import io from 'socket.io-client';

const { width, height } = Dimensions.get('window');

// Ganti dengan IP address server Anda
const API_BASE = "http://192.168.1.100:5000";

interface FamilyMember {
  device_id: string;
  name: string;
  latitude: number;
  longitude: number;
  battery: number;
  speed: number;
  address: string;
  is_online: boolean;
  last_update: string;
  phone?: string;
  marker_icon?: string;
}

interface WeatherData {
  temp: number;
  description: string;
  icon: string;
  city: string;
  feels_like: number;
  humidity: number;
  wind_speed: number;
}

interface TrafficData {
  status: string;
  description: string;
  statusColor: string;
  roads: string[];
}

interface ChatMessage {
  sender: string;
  text: string;
  time: Date;
  type: string;
}

export default function FamilyTrackerApp() {
  const [activeTab, setActiveTab] = useState<'map' | 'members' | 'chat'>('map');
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [traffic, setTraffic] = useState<TrafficData | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [userLocation, setUserLocation] = useState<Location.LocationObjectCoords | null>(null);
  const mapRef = useRef<MapView>(null);
  const socketRef = useRef<any>(null);
  const scrollViewRef = useRef<ScrollView>(null);

  // Initialize socket connection
  useEffect(() => {
    socketRef.current = io(API_BASE, {
      transports: ['websocket']
    });
    
    socketRef.current.on('connect', () => {
      console.log('Connected to server');
    });

    socketRef.current.on('initial_locations', (data: FamilyMember[]) => {
      console.log('Received initial locations:', data);
      setMembers(data);
    });

    socketRef.current.on('location_updated', (member: FamilyMember) => {
      console.log('Location updated:', member.name);
      setMembers(prev => prev.map(m => m.device_id === member.device_id ? member : m));
    });

    socketRef.current.on('chat_message', (msg: ChatMessage) => {
      console.log('New chat message:', msg);
      setChatMessages(prev => [...prev, msg]);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });

    socketRef.current.on('road_conditions', (data: TrafficData) => {
      console.log('Traffic update:', data);
      setTraffic(data);
    });

    socketRef.current.on('disconnect', () => {
      console.log('Disconnected from server');
    });

    socketRef.current.on('error', (error: any) => {
      console.error('Socket error:', error);
    });

    // Load initial data
    fetchWeatherData();
    requestLocationPermission();

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  const requestLocationPermission = async () => {
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        console.log('Location permission granted');
        let location = await Location.getCurrentPositionAsync({});
        setUserLocation(location.coords);
      } else {
        console.log('Location permission denied');
      }
    } catch (error) {
      console.log('Location permission error:', error);
    }
  };

  const fetchWeatherData = async () => {
    try {
      console.log('Fetching weather data...');
      const response = await fetch(`${API_BASE}/api/weather`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      setWeather(data);
      console.log('Weather data loaded:', data);
    } catch (error) {
      console.error('Weather fetch error:', error);
      // Fallback data untuk testing
      setWeather({
        temp: 28,
        description: "Berawan",
        icon: "04d",
        city: "Bogor",
        feels_like: 32,
        humidity: 75,
        wind_speed: 5
      });
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    console.log('Refreshing data...');
    await fetchWeatherData();
    if (socketRef.current) {
      socketRef.current.emit('request_road_conditions');
    }
    setTimeout(() => {
      setRefreshing(false);
      console.log('Refresh completed');
    }, 2000);
  };

  const sendChat = () => {
    if (chatInput.trim() && socketRef.current) {
      const msg: ChatMessage = {
        sender: 'Mobile User',
        text: chatInput,
        time: new Date(),
        type: 'user_message'
      };
      console.log('Sending chat message:', msg);
      socketRef.current.emit('chat_message', msg);
      setChatInput('');
    }
  };

  const requestLocationUpdate = (member: FamilyMember) => {
    const phoneNumber = member.phone || '6281234567890';
    const shortName = member.name.split(' ')[0];
    const message = `Hai ${shortName}! 📍 Bisa share lokasi terkini kamu? Terima kasih! 😊`;
    
    const whatsappUrl = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`;
    
    console.log('Requesting location update via WhatsApp:', whatsappUrl);
    
    Linking.canOpenURL(whatsappUrl).then(supported => {
      if (supported) {
        Linking.openURL(whatsappUrl);
      } else {
        Alert.alert('Error', 'WhatsApp tidak terinstall di device ini');
      }
    }).catch(err => {
      console.error('Error opening WhatsApp:', err);
      Alert.alert('Error', 'Tidak dapat membuka WhatsApp');
    });
  };

  const focusOnMember = (member: FamilyMember) => {
    if (mapRef.current && member.latitude && member.longitude) {
      console.log('Focusing on member:', member.name);
      mapRef.current.animateToRegion({
        latitude: member.latitude,
        longitude: member.longitude,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      }, 1000);
      setActiveTab('map');
    } else {
      console.log('Cannot focus on member - invalid coordinates');
    }
  };

  const getWeatherIcon = (iconCode: string) => {
    const iconMap: {[key: string]: string} = {
      '01d': '☀️', '01n': '🌙', '02d': '⛅', '02n': '☁️',
      '03d': '☁️', '03n': '☁️', '04d': '☁️', '04n': '☁️',
      '09d': '🌧️', '09n': '🌧️', '10d': '🌦️', '10n': '🌦️',
      '11d': '⛈️', '11n': '⛈️', '13d': '❄️', '13n': '❄️',
      '50d': '🌫️', '50n': '🌫️'
    };
    return iconMap[iconCode] || '🌤️';
  };

  const getLastUpdateTime = (lastUpdate: string) => {
    if (!lastUpdate) return "Tidak diketahui";
    try {
      const now = new Date();
      const updateTime = new Date(lastUpdate);
      const diffMinutes = Math.floor((now.getTime() - updateTime.getTime()) / (1000 * 60));
      
      if (diffMinutes < 1) return "Baru saja";
      if (diffMinutes < 60) return `${diffMinutes}m lalu`;
      if (diffMinutes < 1440) return `${Math.floor(diffMinutes / 60)}j lalu`;
      return `${Math.floor(diffMinutes / 1440)}h lalu`;
    } catch (error) {
      return "Waktu tidak valid";
    }
  };

  // Render Map Tab
  const renderMapTab = () => (
    <View style={styles.tabContent}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={{
          latitude: -6.595038,
          longitude: 106.816635,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        }}
        showsUserLocation={true}
        showsMyLocationButton={true}
      >
        {members.filter(m => m.latitude && m.longitude).map((member) => (
          <Marker
            key={member.device_id}
            coordinate={{
              latitude: member.latitude,
              longitude: member.longitude
            }}
            title={member.name}
          >
            <View style={[
              styles.marker,
              { backgroundColor: member.is_online ? '#4CAF50' : '#9E9E9E' }
            ]}>
              <Text style={styles.markerText}>
                {member.name.split(' ')[0][0]}
              </Text>
            </View>
            <Callout tooltip>
              <View style={styles.callout}>
                <Text style={styles.calloutTitle}>{member.name}</Text>
                <Text style={styles.calloutText}>🔋 {member.battery}%</Text>
                <Text style={styles.calloutText}>🚗 {member.speed || 0} km/jam</Text>
                <Text style={styles.calloutText}>📍 {member.address || 'Lokasi tidak tersedia'}</Text>
                <Text style={styles.calloutText}>🕒 {getLastUpdateTime(member.last_update)}</Text>
                <TouchableOpacity 
                  style={styles.whatsappButton}
                  onPress={() => requestLocationUpdate(member)}
                >
                  <Text style={styles.whatsappButtonText}>📍 Minta Update Lokasi</Text>
                </TouchableOpacity>
              </View>
            </Callout>
          </Marker>
        ))}
      </MapView>
      
      {/* Quick Info Overlay */}
      <View style={styles.overlay}>
        {weather && (
          <View style={styles.weatherCard}>
            <Text style={styles.weatherText}>
              {getWeatherIcon(weather.icon)} {weather.temp}°C - {weather.description}
            </Text>
          </View>
        )}
        {traffic && (
          <View style={[styles.trafficCard, {borderLeftColor: getTrafficColor(traffic.statusColor)}]}>
            <Text style={styles.trafficText}>
              🚗 {traffic.status}
            </Text>
          </View>
        )}
      </View>
    </View>
  );

  const getTrafficColor = (statusColor: string) => {
    switch (statusColor) {
      case 'red': return '#e74c3c';
      case 'orange': return '#f39c12';
      case 'green': return '#27ae60';
      default: return '#95a5a6';
    }
  };

  // Render Members Tab
  const renderMembersTab = () => (
    <View style={styles.tabContent}>
      <ScrollView 
        style={styles.membersScroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {members.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="people-outline" size={50} color="#CCCCCC" />
            <Text style={styles.emptyStateText}>Belum ada data anggota</Text>
            <Text style={styles.emptyStateSubtext}>Tarik ke bawah untuk refresh</Text>
          </View>
        ) : (
          members.map((member) => (
            <TouchableOpacity 
              key={member.device_id}
              style={styles.memberCard}
              onPress={() => focusOnMember(member)}
            >
              <View style={[
                styles.memberAvatar,
                { backgroundColor: member.is_online ? '#4CAF50' : '#9E9E9E' }
              ]}>
                <Text style={styles.memberAvatarText}>
                  {member.name.split(' ')[0][0]}
                </Text>
              </View>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>{member.name}</Text>
                <View style={styles.memberDetails}>
                  <Text style={styles.memberStatus}>
                    {member.is_online ? '🟢 Online' : '🔴 Offline'}
                  </Text>
                  <Text style={styles.memberBattery}>🔋 {member.battery}%</Text>
                  {member.speed > 0 && (
                    <Text style={styles.memberSpeed}>🚗 {member.speed} km/jam</Text>
                  )}
                </View>
                <Text style={styles.memberAddress} numberOfLines={1}>
                  {member.address || 'Lokasi tidak tersedia'}
                </Text>
                <Text style={styles.memberUpdate}>
                  🕒 {getLastUpdateTime(member.last_update)}
                </Text>
              </View>
              <TouchableOpacity 
                style={styles.locationRequestBtn}
                onPress={() => requestLocationUpdate(member)}
              >
                <Ionicons name="location" size={20} color="#25D366" />
              </TouchableOpacity>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );

  // Render Chat Tab
  const renderChatTab = () => (
    <View style={styles.tabContent}>
      <ScrollView 
        ref={scrollViewRef}
        style={styles.chatScroll}
        contentContainerStyle={styles.chatContainer}
      >
        {chatMessages.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="chatbubble-outline" size={50} color="#CCCCCC" />
            <Text style={styles.emptyStateText}>Belum ada pesan</Text>
            <Text style={styles.emptyStateSubtext}>Mulai percakapan dengan keluarga!</Text>
          </View>
        ) : (
          chatMessages.map((msg, index) => (
            <View 
              key={index} 
              style={[
                styles.chatMessage,
                msg.type === 'system' ? styles.systemMessage : 
                msg.sender === 'Mobile User' ? styles.userMessage : styles.otherMessage
              ]}
            >
              <Text style={styles.chatSender}>{msg.sender}</Text>
              <Text style={styles.chatText}>{msg.text}</Text>
              <Text style={styles.chatTime}>
                {new Date(msg.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
      
      <View style={styles.chatInputContainer}>
        <TextInput
          style={styles.chatInput}
          value={chatInput}
          onChangeText={setChatInput}
          placeholder="Ketik pesan..."
          multiline
          maxLength={500}
        />
        <TouchableOpacity 
          style={[styles.sendButton, !chatInput.trim() && styles.sendButtonDisabled]}
          onPress={sendChat}
          disabled={!chatInput.trim()}
        >
          <Ionicons name="send" size={20} color="white" />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar backgroundColor="#2C3E50" barStyle="light-content" />
      
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Family Tracker</Text>
        <View style={styles.headerIcons}>
          <TouchableOpacity onPress={onRefresh} style={styles.refreshButton}>
            <Ionicons name="refresh" size={24} color="white" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {activeTab === 'map' && renderMapTab()}
        {activeTab === 'members' && renderMembersTab()}
        {activeTab === 'chat' && renderChatTab()}
      </View>

      {/* Bottom Navigation */}
      <View style={styles.bottomNav}>
        <TouchableOpacity 
          style={[styles.navButton, activeTab === 'map' && styles.navButtonActive]}
          onPress={() => setActiveTab('map')}
        >
          <Ionicons 
            name="map" 
            size={24} 
            color={activeTab === 'map' ? '#3498DB' : '#95A5A6'} 
          />
          <Text style={[
            styles.navText,
            activeTab === 'map' && styles.navTextActive
          ]}>Peta</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.navButton, activeTab === 'members' && styles.navButtonActive]}
          onPress={() => setActiveTab('members')}
        >
          <Ionicons 
            name="people" 
            size={24} 
            color={activeTab === 'members' ? '#3498DB' : '#95A5A6'} 
          />
          <Text style={[
            styles.navText,
            activeTab === 'members' && styles.navTextActive
          ]}>Anggota</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.navButton, activeTab === 'chat' && styles.navButtonActive]}
          onPress={() => setActiveTab('chat')}
        >
          <Ionicons 
            name="chatbubble" 
            size={24} 
            color={activeTab === 'chat' ? '#3498DB' : '#95A5A6'} 
          />
          <Text style={[
            styles.navText,
            activeTab === 'chat' && styles.navTextActive
          ]}>Chat</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ECF0F1',
  },
  header: {
    backgroundColor: '#2C3E50',
    padding: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    color: 'white',
    fontSize: 20,
    fontWeight: 'bold',
  },
  headerIcons: {
    flexDirection: 'row',
  },
  refreshButton: {
    padding: 5,
  },
  content: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
  },
  map: {
    width: '100%',
    height: '100%',
  },
  overlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
  },
  weatherCard: {
    backgroundColor: 'rgba(52, 152, 219, 0.9)',
    padding: 10,
    borderRadius: 8,
    marginBottom: 5,
  },
  weatherText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  trafficCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    padding: 10,
    borderRadius: 8,
    borderLeftWidth: 4,
  },
  trafficText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  marker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'white',
  },
  markerText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
  },
  callout: {
    backgroundColor: 'white',
    padding: 10,
    borderRadius: 8,
    minWidth: 200,
  },
  calloutTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 5,
  },
  calloutText: {
    fontSize: 12,
    marginBottom: 2,
  },
  whatsappButton: {
    backgroundColor: '#25D366',
    padding: 8,
    borderRadius: 5,
    marginTop: 5,
    alignItems: 'center',
  },
  whatsappButtonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 12,
  },
  membersScroll: {
    flex: 1,
  },
  memberCard: {
    flexDirection: 'row',
    backgroundColor: 'white',
    margin: 8,
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  memberAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  memberAvatarText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  memberDetails: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  memberStatus: {
    fontSize: 12,
    marginRight: 8,
  },
  memberBattery: {
    fontSize: 12,
    marginRight: 8,
  },
  memberSpeed: {
    fontSize: 12,
  },
  memberAddress: {
    fontSize: 12,
    color: '#7F8C8D',
    marginBottom: 2,
  },
  memberUpdate: {
    fontSize: 11,
    color: '#E74C3C',
    fontWeight: 'bold',
  },
  locationRequestBtn: {
    padding: 8,
  },
  chatScroll: {
    flex: 1,
  },
  chatContainer: {
    padding: 10,
    flexGrow: 1,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 50,
  },
  emptyStateText: {
    fontSize: 18,
    color: '#7F8C8D',
    marginTop: 10,
    textAlign: 'center',
  },
  emptyStateSubtext: {
    fontSize: 14,
    color: '#BDC3C7',
    marginTop: 5,
    textAlign: 'center',
  },
  chatMessage: {
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
    maxWidth: '80%',
  },
  userMessage: {
    backgroundColor: '#3498DB',
    alignSelf: 'flex-end',
  },
  otherMessage: {
    backgroundColor: '#95A5A6',
    alignSelf: 'flex-start',
  },
  systemMessage: {
    backgroundColor: '#F39C12',
    alignSelf: 'center',
  },
  chatSender: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 12,
    marginBottom: 2,
  },
  chatText: {
    color: 'white',
    fontSize: 14,
  },
  chatTime: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 10,
    marginTop: 2,
    alignSelf: 'flex-end',
  },
  chatInputContainer: {
    flexDirection: 'row',
    padding: 10,
    backgroundColor: 'white',
    borderTopWidth: 1,
    borderTopColor: '#ECF0F1',
    alignItems: 'flex-end',
  },
  chatInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#BDC3C7',
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 10,
    maxHeight: 100,
    marginRight: 10,
    fontSize: 14,
  },
  sendButton: {
    backgroundColor: '#3498DB',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#BDC3C7',
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: 'white',
    borderTopWidth: 1,
    borderTopColor: '#ECF0F1',
    paddingBottom: 5,
  },
  navButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
  },
  navButtonActive: {
    // Active state styling
  },
  navText: {
    fontSize: 12,
    color: '#95A5A6',
    marginTop: 2,
  },
  navTextActive: {
    color: '#3498DB',
    fontWeight: 'bold',
  },
});