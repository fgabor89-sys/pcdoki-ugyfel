import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAHBwceVU-dsWM22BXEUZ1DUJVK2c_g5CU",
  authDomain: "ugyfelkezelo-app.firebaseapp.com",
  projectId: "ugyfelkezelo-app",
  storageBucket: "ugyfelkezelo-app.firebasestorage.app",
  messagingSenderId: "402932699902",
  appId: "1:402932699902:web:96bdf2dc941c3b3ba40baf",
  measurementId: "G-HF9VVTG29Q"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);