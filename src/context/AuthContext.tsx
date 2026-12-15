import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  applyActionCode,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, trackEvent } from '../firebase';
import { BOOTSTRAP_ADMIN_EMAIL, type UserProfile, type UserRole } from '../types/medinova';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  role: UserRole;
  isAdmin: boolean;
  emailVerified: boolean;
  pendingVerificationEmail: string | null;
  authReady: boolean;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    role: 'patient' | 'doctor';
    specialization?: string;
    qualification?: string;
    experienceYears?: number;
    licenseNumber?: string;
  }) => Promise<{ emailVerified: boolean; email: string; verificationSent: boolean; verificationError?: string }>;
  signInWithEmail: (
    email: string,
    password: string,
  ) => Promise<{ emailVerified: boolean; email: string }>;
  signInWithGoogle: (
    preferredRole?: 'patient' | 'doctor',
  ) => Promise<{ emailVerified: boolean; email: string }>;
  sendResetPassword: (email: string) => Promise<void>;
  recheckEmailVerification: () => Promise<boolean>;
  verifyEmailWithOobCode: (oobCode: string) => Promise<boolean>;
  clearPendingVerification: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function buildAuthOnlyProfile(user: User, preferredRole: UserRole = 'patient'): {
  profile: UserProfile;
  isAdmin: boolean;
} {
  const verified = Boolean(user.emailVerified);
  const isAdmin =
    verified && (user.email ?? '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const role: UserRole = isAdmin ? 'admin' : preferredRole;
  return {
    isAdmin,
    profile: {
      uid: user.uid,
      email: user.email ?? '',
      displayName: user.displayName ?? user.email?.split('@')[0] ?? 'User',
      role,
      photoURL: user.photoURL ?? '',
    },
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdminFlag, setIsAdminFlag] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Prevents onAuthStateChanged from signing out mid-signup before sendEmailVerification finishes
  const authFlowActiveRef = useRef(false);

  const applyVerifiedUser = useCallback((user: User, preferredRole: UserRole = 'patient') => {
    const { profile: authProfile, isAdmin } = buildAuthOnlyProfile(user, preferredRole);
    setFirebaseUser(user);
    setProfile(authProfile);
    setIsAdminFlag(isAdmin);
    setEmailVerified(true);
    setPendingVerificationEmail(null);
  }, []);

  const clearSignedOutState = useCallback((keepPendingEmail?: string | null) => {
    setFirebaseUser(null);
    setProfile(null);
    setIsAdminFlag(false);
    setEmailVerified(false);
    if (keepPendingEmail !== undefined) {
      setPendingVerificationEmail(keepPendingEmail);
    }
  }, []);

  useEffect(() => {
    let active = true;

    void setPersistence(auth, browserLocalPersistence).catch((err) => {
      console.warn('Auth persistence setup skipped:', err);
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active || authFlowActiveRef.current) return;

      if (!user) {
        clearSignedOutState();
        if (active) setAuthReady(true);
        return;
      }

      try {
        await reload(user);
      } catch {
        // Fall back to current Auth user object if offline
      }

      if (!active || authFlowActiveRef.current) return;
      const freshUser = auth.currentUser ?? user;

      // Never keep an unverified email/password user signed in
      if (!freshUser.emailVerified) {
        const unverifiedEmail = freshUser.email ?? '';
        setPendingVerificationEmail(unverifiedEmail || null);
        try {
          await signOut(auth);
        } catch {
          // Ignore sign-out error
        }
        if (active) {
          clearSignedOutState(unverifiedEmail || null);
          setAuthReady(true);
        }
        return;
      }

      applyVerifiedUser(freshUser);
      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [applyVerifiedUser, clearSignedOutState]);

  const signUpWithEmail = useCallback<AuthContextValue['signUpWithEmail']>(
    async (params) => {
      const trimmedEmail = params.email.trim();
      authFlowActiveRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, params.password);
        await updateProfile(cred.user, { displayName: params.displayName.trim() });

        let verificationSent = false;
        let verificationError: string | undefined;
        try {
          await sendEmailVerification(cred.user);
          verificationSent = true;
        } catch (err) {
          verificationError =
            err instanceof Error
              ? err.message
              : 'Verification email could not be sent right now.';
        }

        // Immediately sign out so newly registered users are NOT signed in automatically
        setPendingVerificationEmail(trimmedEmail);
        await signOut(auth);
        clearSignedOutState(trimmedEmail);
        setAuthReady(true);

        trackEvent('sign_up', { method: 'password', role: params.role });
        return {
          emailVerified: false,
          email: trimmedEmail,
          verificationSent,
          verificationError,
        };
      } finally {
        authFlowActiveRef.current = false;
      }
    },
    [clearSignedOutState],
  );

  const signInWithEmail = useCallback<AuthContextValue['signInWithEmail']>(
    async (email, password) => {
      const trimmedEmail = email.trim();
      authFlowActiveRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        try {
          await reload(cred.user);
        } catch {
          // Proceed with returned user state if offline
        }
        const freshUser = auth.currentUser ?? cred.user;

        if (!freshUser.emailVerified) {
          const unverifiedEmail = freshUser.email ?? trimmedEmail;
          setPendingVerificationEmail(unverifiedEmail);
          // Block access by signing out immediately
          await signOut(auth);
          clearSignedOutState(unverifiedEmail);
          setAuthReady(true);
          return { emailVerified: false, email: unverifiedEmail };
        }

        await freshUser.getIdToken(true).catch(() => undefined);
        applyVerifiedUser(freshUser);
        setAuthReady(true);
        trackEvent('login', { method: 'password' });
        return { emailVerified: true, email: freshUser.email ?? trimmedEmail };
      } finally {
        authFlowActiveRef.current = false;
      }
    },
    [applyVerifiedUser, clearSignedOutState],
  );

  const signInWithGoogle = useCallback<AuthContextValue['signInWithGoogle']>(
    async (preferredRole: 'patient' | 'doctor' = 'patient') => {
      authFlowActiveRef.current = true;
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        const freshUser = auth.currentUser ?? cred.user;

        if (!freshUser.emailVerified) {
          const unverifiedEmail = freshUser.email ?? '';
          setPendingVerificationEmail(unverifiedEmail || null);
          await signOut(auth);
          clearSignedOutState(unverifiedEmail || null);
          setAuthReady(true);
          return { emailVerified: false, email: unverifiedEmail };
        }

        await freshUser.getIdToken(true).catch(() => undefined);
        applyVerifiedUser(freshUser, preferredRole);
        setAuthReady(true);
        trackEvent('login', { method: 'google' });
        return { emailVerified: true, email: freshUser.email ?? '' };
      } finally {
        authFlowActiveRef.current = false;
      }
    },
    [applyVerifiedUser, clearSignedOutState],
  );

  const sendResetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const recheckEmailVerification = useCallback(async (): Promise<boolean> => {
    const user = auth.currentUser;
    if (!user) {
      setEmailVerified(false);
      return false;
    }
    try {
      await reload(user);
    } catch {
      // Fall back to existing state
    }
    const freshUser = auth.currentUser ?? user;
    const verified = Boolean(freshUser.emailVerified);
    if (!verified) {
      const unverifiedEmail = freshUser.email ?? null;
      await signOut(auth);
      clearSignedOutState(unverifiedEmail);
      return false;
    }
    await freshUser.getIdToken(true).catch(() => undefined);
    applyVerifiedUser(freshUser);
    return true;
  }, [applyVerifiedUser, clearSignedOutState]);

  const verifyEmailWithOobCode = useCallback(
    async (oobCode: string): Promise<boolean> => {
      await applyActionCode(auth, oobCode);
      const user = auth.currentUser;
      if (user) {
        await reload(user);
        const freshUser = auth.currentUser ?? user;
        if (freshUser.emailVerified) {
          await freshUser.getIdToken(true).catch(() => undefined);
          applyVerifiedUser(freshUser);
        }
      }
      return true;
    },
    [applyVerifiedUser],
  );

  const clearPendingVerification = useCallback(() => {
    setPendingVerificationEmail(null);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    clearSignedOutState(null);
  }, [clearSignedOutState]);

  const refreshProfile = useCallback(async () => {
    const user = auth.currentUser ?? firebaseUser;
    if (user && user.emailVerified) {
      applyVerifiedUser(user, profile?.role ?? 'patient');
    }
  }, [applyVerifiedUser, firebaseUser, profile?.role]);

  const role: UserRole = isAdminFlag ? 'admin' : profile?.role ?? 'patient';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        role,
        isAdmin: isAdminFlag,
        emailVerified,
        pendingVerificationEmail,
        authReady,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        sendResetPassword,
        recheckEmailVerification,
        verifyEmailWithOobCode,
        clearPendingVerification,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
