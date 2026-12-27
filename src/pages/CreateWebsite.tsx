import React, { useState, useEffect } from 'react';
import { getTemplate1DefaultPages } from '@/lib/templates/template1';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { auth, db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp, setDoc, doc, getDocs, query, where, getDoc } from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { motion } from 'motion/react';
import { Heart, Loader2 } from 'lucide-react';
import { syncUserProfile } from '@/lib/userProfile';
import { LoadingFallback } from '@/App';
import { getUserMaxWebsites } from '@/lib/limits';

export function CreateWebsite() {
  const [searchParams] = useSearchParams();
  const templateId = searchParams.get('template') || 'template-1';
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState('Initializing...');
  const navigate = useNavigate();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        navigate('/login');
        return;
      }

      try {
        setStatus('Checking permissions...');
        const profile = await syncUserProfile(currentUser);

        if (profile.status === 'suspended') {
          setStatus('Account suspended. Access denied.');
          setTimeout(() => navigate('/login'), 2500);
          return;
        }

        // Check creation limit dynamically based on the user's plan.
        if (profile.role !== 'superadmin') {
          const maxWebsites = getUserMaxWebsites(profile);
          const weddingsQuery = query(collection(db, 'weddings'), where('ownerId', '==', currentUser.uid));
          const weddingsSnap = await getDocs(weddingsQuery);
          if (weddingsSnap.size >= maxWebsites) {
            setStatus(`Creation limit reached! Your plan is limited to ${maxWebsites} website${maxWebsites === 1 ? '' : 's'}.`);
            setTimeout(() => navigate('/dashboard'), 3500);
            return;
          }
        }

        setStatus('Creating your wedding project...');
        
        const paletteStr = searchParams.get('palette');
        const fontsStr = searchParams.get('fonts');
        
        const customPalette = paletteStr ? JSON.parse(decodeURIComponent(paletteStr)) : null;
        const customFonts = fontsStr ? JSON.parse(decodeURIComponent(fontsStr)) : null;

        // Fetch template settings if applicable
        let templateDefaults: any = {};
        if (templateId === 'template-1') {
          try {
            const templateDoc = await getDoc(doc(db, 'settings', 'preview-template-1'));
            if (templateDoc.exists()) {
              const data = templateDoc.data();
              // Remove fields that shouldn't be copied
              const { id, ownerId, slug, isPublished, createdAt, updatedAt, ...rest } = data;
              templateDefaults = rest;
              console.log('Using preview-template-1 settings as base');
            }
          } catch (err) {
            console.warn('Failed to fetch template defaults:', err);
          }
        }

        // 1. Create the wedding record
        const docRef = await addDoc(collection(db, 'weddings'), {
          ownerId: currentUser.uid,
          templateId,
          coupleNames: templateDefaults.coupleNames || '',
          weddingDate: templateDefaults.weddingDate || '',
          createdAt: serverTimestamp(),
          isPublished: true
        });

        // 2. Initialize settings for this ID
        setStatus('Setting up templates...');
        const isCustomTemplate = templateId === 'custom';
        const isTemplate1 = templateId === 'template-1' || templateId === 'preview-template-1';

        // Build initial settings — blank canvas gets a clean slate with no theme
        const initialSettings: Record<string, any> = isCustomTemplate
          ? {
              coupleNames: '',
              weddingDate: '',
              templateId: 'custom',         // explicit — never falls back to default
              ownerId: currentUser.uid,
              slug: '',
              isPublished: true,
              createdAt: serverTimestamp(),
              customPages: [],              // blank canvas starts with zero pages
              theme: { palette: null, fonts: null },
            }
          : {
              ...templateDefaults,
              coupleNames: templateDefaults.coupleNames || '',
              weddingDate: templateDefaults.weddingDate || '',
              templateId: isTemplate1 ? 'template-1' : templateId,
              ownerId: currentUser.uid,
              slug: '',
              isPublished: true,
              createdAt: serverTimestamp(),
              customPages: templateDefaults.customPages || (isTemplate1 ? getTemplate1DefaultPages(templateDefaults) : []),
              theme: {
                palette: customPalette || templateDefaults.theme?.palette || templateDefaults.siteStyles?.palette,
                fonts: customFonts || templateDefaults.theme?.fonts || templateDefaults.siteStyles?.fontPack
              },
            };

        await setDoc(doc(db, 'settings', docRef.id), initialSettings);
        await setDoc(doc(db, 'wedding_counters', docRef.id), {
          weddingId: docRef.id,
          guestCount: 0,
          nextSeq: 1,
          version: 1,
          updatedAt: serverTimestamp(),
        });

        const redirectPath = profile?.role === 'superadmin' ? '/superadmin' : '/dashboard';
        navigate(redirectPath);
      } catch (error) {
        console.error("Creation failed:", error);
        setStatus('Error creating project. Please try again.');
      }
    });

    return () => unsub();
  }, [templateId, navigate]);

  return <LoadingFallback message={status} />;
}

