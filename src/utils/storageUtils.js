/**
 * Utility functions for Chrome storage and Firebase integration
 */

import { initializeApp } from 'firebase/app';
import { getFirestore, doc, setDoc, getDoc } from 'firebase/firestore';
import { getStorage as getFirebaseStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

// Initialize Firebase (make sure to replace with your config)
const firebaseConfig = {
  // Your Firebase config here
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const storage = getFirebaseStorage(app);

/**
 * Gets data from storage
 * @param {string} key - Storage key
 * @param {string} storageType - 'local', 'sync', or 'firebase'
 * @returns {Promise} Stored data
 */
export const getStorage = async (key, storageType = 'local') => {
  try {
    switch (storageType) {
      case 'local':
        return new Promise(resolve => {
          chrome.storage.local.get(key, result => resolve(result[key]));
        });
      
      case 'sync':
        return new Promise(resolve => {
          chrome.storage.sync.get(key, result => resolve(result[key]));
        });
      
      case 'firebase':
        const docRef = doc(db, 'userData', key);
        const docSnap = await getDoc(docRef);
        return docSnap.exists() ? docSnap.data() : null;
      
      default:
        throw new Error('Invalid storage type');
    }
  } catch (error) {
    console.error('Storage get error:', error);
    throw error;
  }
};

/**
 * Sets data in storage
 * @param {string} key - Storage key
 * @param {any} value - Data to store
 * @param {string} storageType - 'local', 'sync', or 'firebase'
 */
export const setStorage = async (key, value, storageType = 'local') => {
  try {
    switch (storageType) {
      case 'local':
        await chrome.storage.local.set({ [key]: value });
        break;
      
      case 'sync':
        await chrome.storage.sync.set({ [key]: value });
        break;
      
      case 'firebase':
        await setDoc(doc(db, 'userData', key), { value });
        break;
      
      default:
        throw new Error('Invalid storage type');
    }
  } catch (error) {
    console.error('Storage set error:', error);
    throw error;
  }
};

/**
 * Removes data from storage
 * @param {string} key - Storage key
 * @param {string} storageType - 'local', 'sync', or 'firebase'
 */
export const removeStorage = async (key, storageType = 'local') => {
  try {
    switch (storageType) {
      case 'local':
        await chrome.storage.local.remove(key);
        break;
      
      case 'sync':
        await chrome.storage.sync.remove(key);
        break;
      
      case 'firebase':
        await deleteDoc(doc(db, 'userData', key));
        break;
      
      default:
        throw new Error('Invalid storage type');
    }
  } catch (error) {
    console.error('Storage remove error:', error);
    throw error;
  }
};

/**
 * Backs up data to Firebase Storage
 * @param {Object} data - Data to backup
 * @param {string} userId - User ID
 */
export const backupToCloud = async (data, userId) => {
  try {
    const backupRef = ref(storage, `backups/${userId}/${Date.now()}.json`);
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    await uploadBytes(backupRef, blob);
    return await getDownloadURL(backupRef);
  } catch (error) {
    console.error('Backup error:', error);
    throw error;
  }
};

export default {
  getStorage,
  setStorage,
  removeStorage,
  backupToCloud
};