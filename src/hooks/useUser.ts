import { useState, useEffect } from 'react';
import { 
  onAuthStateChanged, 
  User as FirebaseUser,
  signInWithPopup,
  signOut as firebaseSignOut,
  GoogleAuthProvider
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { auth, db, handleFirestoreError } from '../firebase';
import { OperationType } from '../types';

const googleProvider = new GoogleAuthProvider();

export function useUser() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        setUser(firebaseUser);
        if (firebaseUser) {
          await syncCredits(firebaseUser);
        } else {
          setCredits(null);
        }
      } catch (err) {
        console.error("Auth state sync error:", err);
      } finally {
        setIsLoading(false);
      }
    });

    return () => unsub();
  }, []);

  const syncCredits = async (firebaseUser: FirebaseUser) => {
    const userPath = `users/${firebaseUser.uid}`;
    try {
      const userDocRef = doc(db, 'users', firebaseUser.uid);
      const userDoc = await getDoc(userDocRef);
      
      if (userDoc.exists()) {
        setCredits(userDoc.data().credits);
      } else {
        const initialCredits = 10;
        await setDoc(userDocRef, {
          email: firebaseUser.email,
          credits: initialCredits,
          updatedAt: serverTimestamp()
        });
        setCredits(initialCredits);
      }
    } catch (err: any) {
      console.warn("Credits sync failed:", err);
      // Still show the app even if credits fail to load
      setCredits(0);
      try {
        handleFirestoreError(err, OperationType.GET, userPath);
      } catch (e) {
        // Silent catch for the throw in handleFirestoreError
      }
    }
  };

  const deductCredit = async () => {
    if (!user || credits === null || credits <= 0) return false;
    const userPath = `users/${user.uid}`;
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await updateDoc(userDocRef, {
        credits: credits - 1,
        updatedAt: serverTimestamp()
      });
      setCredits(prev => (prev !== null ? prev - 1 : null));
      return true;
    } catch (err: any) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
      return false;
    }
  };

  const rechargeCredits = async () => {
    if (!user || credits === null) return false;
    const userPath = `users/${user.uid}`;
    const rechargeId = `${user.uid}_${Date.now()}`;
    const rechargePath = `recharges/${rechargeId}`;
    try {
      const userDocRef = doc(db, 'users', user.uid);
      const rechargeRef = doc(db, 'recharges', rechargeId);

      await setDoc(rechargeRef, {
        userId: user.uid,
        email: user.email,
        amount: 10,
        status: 'approved',
        txId: 'NEURAL_GIFT_' + Date.now().toString(36).toUpperCase(),
        createdAt: serverTimestamp()
      });

      await updateDoc(userDocRef, {
        credits: credits + 10,
        updatedAt: serverTimestamp()
      });
      
      setCredits(prev => (prev !== null ? prev + 10 : 10));
      return true;
    } catch (err: any) {
      handleFirestoreError(err, OperationType.WRITE, rechargePath);
      return false;
    }
  };

  const signIn = () => signInWithPopup(auth, googleProvider);
  const signOut = () => firebaseSignOut(auth);

  return {
    user,
    credits,
    isLoading,
    error,
    setError,
    signIn,
    signOut,
    deductCredit,
    rechargeCredits
  };
}
