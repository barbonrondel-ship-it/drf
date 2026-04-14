// src/firebase.js
import { initializeApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBvKBy8X-yextr1i2GQ31bKC0zrfqOHSuE",
  authDomain: "financial-oversight.firebaseapp.com",
  projectId: "financial-oversight",
  storageBucket: "financial-oversight.appspot.com",
  messagingSenderId: "95698424937",
  appId: "1:95698424937:web:f02ce1bdcc23eef397fef8",
  measurementId: "G-4WYFG3P30W"
};

// Initialize Firebase only once
let app;
if (getApps().length === 0) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApps()[0];
}

export const auth = getAuth(app);
export const db = getFirestore(app);