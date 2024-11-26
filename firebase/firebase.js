// Import the functions you need from the SDKs you need

import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAuth } from 'firebase/auth';

// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional

export const firebaseConfig = {
  apiKey: "AIzaSyAciZyjE4DDAFSbOYSn4z7riHYal0wjGRA",
  authDomain: "smartflow-extention.firebaseapp.com",
  projectId: "smartflow-extention",
  storageBucket: "smartflow-extention.firebasestorage.app",
  messagingSenderId: "561117596408",
  appId: "1:561117596408:web:bb13f954cec3111cb9490d",
  measurementId: "G-RNN3R6T09T"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize services
const db = getFirestore(app);
const storage = getStorage(app);
const auth = getAuth(app);

export { app, db, storage, auth };