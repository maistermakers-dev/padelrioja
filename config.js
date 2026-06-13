// config.js - Firebase config usando SDK compat (ya cargado en index.html)

const firebaseConfig = {
  apiKey: "AIzaSyCFhsMIOJaLbx5vyIMygI8FmZLMYp5R4-0",
  authDomain: "padelrioja.firebaseapp.com",
  projectId: "padelrioja",
  storageBucket: "padelrioja.firebasestorage.app",
  messagingSenderId: "155282210361",
  appId: "1:155282210361:web:feeaadeb0e33949591d7e8",
  measurementId: "G-D32T8LRFX4"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
