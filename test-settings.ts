import { initializeApp } from 'firebase/app';
import { getFirestore, doc, setDoc } from 'firebase/firestore';
import fs from 'fs';

const firebaseConfig = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function run() {
  try {
    await setDoc(doc(db, 'settings', 'test-doc'), { test: 1 });
    console.log("Success write!");
  } catch (e: any) {
    console.error("Error:", e.message, e.code);
  }
  process.exit(0);
}
run();
