// src/utils/storageUtils.js

import { doc, getDoc, setDoc, deleteDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase/firebase';

export const getStorage = async (key) => {
  try {
    // Always try chrome.storage first
    if (chrome?.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.get([key], (result) => {
          resolve(result[key]);
        });
      });
    }

    // Only use Firestore as fallback if chrome.storage is not available
    const docRef = doc(db, 'storage', key);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? docSnap.data().value : null;
  } catch (error) {
    console.error('Error getting from storage:', error);
    // Return null instead of throwing error
    return null;
  }
};

export const setStorage = async (key, value) => {
  try {
    // Always try chrome.storage first
    if (chrome?.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, () => {
          resolve();
        });
      });
    }

    // Only use Firestore as fallback
    const docRef = doc(db, 'storage', key);
    await setDoc(docRef, { value });
  } catch (error) {
    console.error('Error setting in storage:', error);
    // Continue without throwing error
  }
};

export const removeStorage = async (key) => {
  try {
    // Remove from chrome.storage
    if (chrome?.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.remove(key, resolve);
      });
    }

    // Remove from Firestore
    const docRef = doc(db, 'storage', key);
    await deleteDoc(docRef);
  } catch (error) {
    console.error('Error removing from storage:', error);
  }
};

export const getManyStorage = async (keys) => {
  try {
    // Try chrome.storage first
    if (chrome?.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.get(keys, resolve);
      });
    }

    // Fallback to Firestore
    const results = {};
    const snapshots = await Promise.all(
      keys.map(key => getDoc(doc(db, 'storage', key)))
    );

    snapshots.forEach((snap, index) => {
      if (snap.exists()) {
        results[keys[index]] = snap.data().value;
      }
    });

    return results;
  } catch (error) {
    console.error('Error getting multiple keys:', error);
    return {};
  }
};

export const setManyStorage = async (items) => {
  try {
    // Try chrome.storage first
    if (chrome?.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.set(items, resolve);
      });
    }

    // Fallback to Firestore
    await Promise.all(
      Object.entries(items).map(([key, value]) => 
        setDoc(doc(db, 'storage', key), { value })
      )
    );
  } catch (error) {
    console.error('Error setting multiple items:', error);
  }
};

export const clearStorage = async () => {
  try {
    // Clear chrome.storage
    if (chrome?.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.clear(resolve);
      });
    }

    // Clear Firestore
    const snapshot = await getDocs(collection(db, 'storage'));
    await Promise.all(
      snapshot.docs.map(doc => deleteDoc(doc.ref))
    );
  } catch (error) {
    console.error('Error clearing storage:', error);
  }
};

export default {
  getStorage,
  setStorage,
  removeStorage,
  getManyStorage,
  setManyStorage,
  clearStorage
};