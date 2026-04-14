import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { signOut } from 'firebase/auth';
import { auth } from '../../firebase';

export default function HomeScreen({ navigation }) {
  const handleLogout = async () => {
    await signOut(auth);
    navigation.reset({ index: 0, routes:[{ name:'Login' }] });
  };

  return (
    <View style={{ flex:1, backgroundColor:'#2c3e50' }}>
      <TouchableOpacity onPress={handleLogout} style={{ position:'absolute', top:50, right:20, backgroundColor:'#e74c3c', padding:10, borderRadius:5 }}>
        <Text style={{ color:'white' }}>LOGOUT</Text>
      </TouchableOpacity>
      <View style={{ flex:1, justifyContent:'center', alignItems:'center' }}>
        <Text style={{ color:'white', fontSize:30 }}>ADMIN</Text>
      </View>
    </View>
  );
}