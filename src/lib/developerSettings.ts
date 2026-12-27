import { useState, useEffect } from 'react';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
import { db, auth } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';

export interface DeveloperSettings {
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  mediaLibraryEnabled?: boolean;
  mediaLibrary?: string[];
}

const DEFAULT_DEVELOPER_SETTINGS: DeveloperSettings = {
  cloudinaryCloudName: '',
  cloudinaryUploadPreset: '',
  mediaLibraryEnabled: false,
  mediaLibrary: [],
};

export function useDeveloperSettings() {
  const [settings, setSettings] = useState<DeveloperSettings>(
    DEFAULT_DEVELOPER_SETTINGS
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [globalSettings, setGlobalSettings] = useState<Partial<DeveloperSettings>>({});

  /**
   * Global Settings Listener (SuperAdmin overrides)
   */
  useEffect(() => {
    const unsubGlobals = onSnapshot(doc(db, 'globals', 'app_config'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        console.log('[DeveloperSettings] Received global config:', data);
        setGlobalSettings({
          cloudinaryCloudName: data.cloudinaryCloudName,
          cloudinaryUploadPreset: data.cloudinaryUploadPreset,
          mediaLibraryEnabled: data.globalMediaLibraryVisible,
          mediaLibrary: data.globalMediaLibrary || []
        });
      } else {
        console.warn('[DeveloperSettings] Global config (globals/app_config) does not exist.');
      }
    }, (err) => {
      console.error('[DeveloperSettings] Error listening to global config:', err);
    });
    return () => unsubGlobals();
  }, []);

  /**
   * Auth Listener
   */
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserId(user.uid);
      } else {
        setUserId(null);
        setSettings(DEFAULT_DEVELOPER_SETTINGS);
        setLoading(false);
        setError(null);
      }
    });

    return () => unsubAuth();
  }, []);

  /**
   * Firestore Realtime Listener
   */
  useEffect(() => {
    let active = true;

    if (!userId) {
      setLoading(false);
      return;
    }

    setLoading(true);

    console.log(
      `[DeveloperSettings] Listening to settings for user ${userId}`
    );

    const docRef = doc(db, 'developer_settings', userId);

    const unsubSnapshot = onSnapshot(
      docRef,

      // Success
      (docSnap) => {
        if (!active) return;

        console.log(
          `[DeveloperSettings] Snapshot received: ${docRef.path}`
        );

        if (docSnap.exists()) {
          const data = docSnap.data() as DeveloperSettings;

          console.log('[DeveloperSettings] Settings loaded:', data);

          setSettings(data);
        } else {
          console.log(
            '[DeveloperSettings] No settings found, using defaults'
          );

          setSettings(DEFAULT_DEVELOPER_SETTINGS);
        }

        setError(null);
        setLoading(false);
      },

      // Error
      (err: any) => {
        if (!active) return;

        console.error(
          '[DeveloperSettings] Snapshot error:',
          err
        );

        console.error(
          '[DeveloperSettings] Firebase Error Details:',
          {
            code: err.code,
            message: err.message,
            path: docRef.path,
            userId,
          }
        );

        if (err.code === 'permission-denied') {
          setSettings(DEFAULT_DEVELOPER_SETTINGS);
        } else {
          setError('Unable to load developer settings.');
        }

        setLoading(false);
      }
    );

    return () => {
      active = false;
      unsubSnapshot();
    };
  }, [userId]);

  /**
   * Update Settings
   */
  const updateDeveloperSettings = async (
    newSettings: Partial<DeveloperSettings>
  ) => {
    if (!userId) {
      console.error(
        '[DeveloperSettings] Cannot update: No authenticated user'
      );

      throw new Error('User not authenticated');
    }

    try {
      console.log(
        `[DeveloperSettings] Updating settings for user ${userId}`
      );

      const docRef = doc(db, 'developer_settings', userId);

      console.log(
        `[DeveloperSettings] Saving to path: ${docRef.path}`
      );

      console.log(
        '[DeveloperSettings] New Settings:',
        newSettings
      );

      await setDoc(docRef, newSettings, {
        merge: true,
      });

      console.log(
        '[DeveloperSettings] Settings updated successfully'
      );

      setError(null);
    } catch (err: any) {
      console.error(
        '[DeveloperSettings] Error updating settings:',
        err
      );

      console.error(
        '[DeveloperSettings] Firebase Error Details:',
        {
          code: err.code,
          message: err.message,
          userId,
          path: `developer_settings/${userId}`,
        }
      );

      setError('Failed to save developer settings.');

      throw err;
    }
  };

  return {
    developerSettings: {
      ...settings,
      ...globalSettings,
      mediaLibrary: [
        ...(globalSettings.mediaLibrary || []),
        ...(settings.mediaLibrary || [])
      ].filter((v, i, a) => a.indexOf(v) === i)
    },
    updateDeveloperSettings,
    loadingDeveloperSettings: loading,
    developerSettingsError: error,
  };
}