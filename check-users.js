import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs } from 'firebase/firestore';

const firebaseConfig = require('./firebase-applet-config.json');

const app = initializeApp(firebaseConfig.firebase);
const db = getFirestore(app);

async function checkUsers() {
  const usersSnapshot = await getDocs(collection(db, 'users'));
  console.log("Number of users:", usersSnapshot.docs.length);
  usersSnapshot.docs.forEach(doc => {
    console.log(doc.id, doc.data().email, doc.data().role);
  });
}

checkUsers().catch(console.error);
