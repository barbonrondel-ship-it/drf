import React, { useState, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { View, ActivityIndicator } from 'react-native';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './src/firebase';

import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import BarangayScreen from './src/screens/BarangayScreen';
import CityScreen from './src/screens/CityScreen';

const Stack = createStackNavigator();

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (usr) => {
      setUser(usr);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  if (loading) {
    return (
      <View style={{ flex:1, justifyContent:'center', alignItems:'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const getScreenByEmail = () => {
    if (!user) return 'Login';

    const email = user.email.toLowerCase();

    if (email === 'admin@gmail.com') return 'Home';
    if (email === 'barangay@gmail.com') return 'Barangay';
    if (email === 'city@gmail.com') return 'City';

    return 'Login';
  };

  return (
    <NavigationContainer>
      <Stack.Navigator
        key={getScreenByEmail()} // 🔥 forces re-render (VERY IMPORTANT)
        initialRouteName={getScreenByEmail()}
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Barangay" component={BarangayScreen} />
        <Stack.Screen name="City" component={CityScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}