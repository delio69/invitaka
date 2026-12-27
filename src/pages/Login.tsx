import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { auth, googleProvider, db } from '@/lib/firebase';
import { signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { X, ArrowLeft, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { syncUserProfile, getUserProfile } from '@/lib/userProfile';
import stationeryImg from '@/assets/images/editorial_wedding_stationery_1797870973210.jpg';

export function Login() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u) {
        if (loading) return;
        setLoading(true);
        try {
          const profile = await syncUserProfile(u, false);
          if (!profile) {
            if (!isSignUp) {
              await signOut(auth);
              setError("Account not found. Please sign up first.");
            }
            return;
          }
          if (profile.status === 'suspended') {
            await signOut(auth);
            setError("This account has been suspended by the administrator.");
            return;
          }
          navigate(profile.role === 'superadmin' ? '/superadmin' : '/dashboard');
        } catch (err: any) {
          setError(err.message);
        } finally {
          setLoading(false);
        }
      }
    });
    return () => unsub();
  }, [navigate, isSignUp]);

  const handleGoogleLogin = async () => {
    setLoading(true); setError(null);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      const snap = await getDoc(doc(db, 'users', res.user.uid));
      const adminSnap = await getDoc(doc(db, 'admins', res.user.uid));
      if (!snap.exists() && !adminSnap.exists()) {
        try { await res.user.delete(); } catch {}
        await signOut(auth);
        setError("Account not found. Please sign up first.");
        return;
      }
      const profile = await syncUserProfile(res.user, false);
      if (!profile || profile.status === 'suspended') { await signOut(auth); setError("This account is not available."); return; }
      navigate(profile.role === 'superadmin' ? '/superadmin' : '/dashboard');
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  };

  const handleGoogleSignUp = async () => {
    setLoading(true); setError(null);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      const existingProfile = await getUserProfile(res.user.uid);
      if (existingProfile) {
        await signOut(auth);
        setError("Account already exists. Please Sign In instead.");
        setLoading(false);
        return;
      }

      const profile = await syncUserProfile(res.user, true);
      if (!profile || profile.status === 'suspended') { await signOut(auth); setError("Could not create profile."); return; }
      navigate('/dashboard');
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError(null);
    try {
      let loggedUser;
      if (isSignUp) {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        loggedUser = cred.user;
        await syncUserProfile(loggedUser, true);
      } else {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        loggedUser = cred.user;
      }
      const profile = await syncUserProfile(loggedUser!, !isSignUp ? false : true);
      if (!profile) { await signOut(auth); setError("Account record not found."); return; }
      if (profile.status === 'suspended') { await signOut(auth); setError("This account has been suspended."); return; }
      navigate(profile.role === 'superadmin' ? '/superadmin' : '/dashboard');
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen flex font-sans bg-[#F8F6F1] text-[#1A1715]">
      {/* Left Panel — Editorial Poster Showcase */}
      <div className="hidden lg:flex lg:w-[48%] relative overflow-hidden bg-[#1A1715] text-[#F8F6F1] border-r border-[#D6D0C4]">
        <div className="absolute inset-0 editorial-grid-bg-dark pointer-events-none" />
        <img
          src={stationeryImg}
          alt="Minimalist wedding invitation suite on cotton paper"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(180deg, rgba(26,23,21,0.82) 0%, rgba(26,23,21,0.68) 45%, rgba(26,23,21,0.94) 100%)'
          }}
        />

        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div className="flex items-center justify-between">
            <Link to="/" className="font-display-impeccable text-2xl font-bold tracking-tight text-[#F8F6F1] lowercase whitespace-nowrap">
              invitado
            </Link>
            <span className="font-mono text-[11px] tracking-widest uppercase text-[#F8F6F1]/60 tabular-nums">
              Edition 2026
            </span>
          </div>

          <div className="space-y-6 max-w-md">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C55221] font-semibold">
              Wedding Invitation Studio
            </p>
            <h2 className="font-display-impeccable text-4xl xl:text-5xl font-bold text-[#F8F6F1] leading-[1.08] tracking-tight">
              Your celebration, composed with intention.
            </h2>
            <p className="text-[#F8F6F1]/75 text-sm leading-relaxed">
              Publish multi-page wedding invitations, track guest responses in real time, and arrange seating tables from a calm studio.
            </p>
          </div>

          <div className="pt-6 border-t border-[#F8F6F1]/15 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono text-[#F8F6F1]/70">
            <span>12 Curated Palettes</span>
            <span aria-hidden="true">·</span>
            <span>Real-Time RSVPs</span>
            <span aria-hidden="true">·</span>
            <span>Seating Planner</span>
            <span aria-hidden="true">·</span>
            <span>Free to Start</span>
          </div>
        </div>
      </div>

      {/* Right Panel — Auth Form */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 md:p-12 bg-[#F8F6F1] relative">
        <Link
          to="/"
          className="absolute top-6 left-6 inline-flex items-center gap-2 text-[#524C44] hover:text-[#1A1715] transition-colors text-xs font-mono uppercase tracking-wider font-medium"
        >
          <ArrowLeft className="w-4 h-4" /> Home
        </Link>

        <div className="lg:hidden flex items-center mb-8">
          <span className="font-display-impeccable text-2xl font-bold tracking-tight text-[#1A1715] lowercase">
            invitado
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="w-full max-w-md bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm p-8 md:p-10 shadow-sm"
        >
          <div className="mb-7 pb-6 border-b border-[#D6D0C4]">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#C55221] font-semibold mb-2">
              {isSignUp ? '01 · New Account' : '01 · Member Access'}
            </p>
            <h1 className="font-display-impeccable text-3xl font-bold text-[#1A1715] leading-tight mb-1.5">
              {isSignUp ? 'Create your account' : 'Welcome back'}
            </h1>
            <p className="text-[#524C44] text-sm">
              {isSignUp ? 'Start building your wedding site today.' : 'Sign in to manage your wedding websites.'}
            </p>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="mb-5 flex items-start gap-3 bg-[#C55221]/10 border border-[#C55221]/30 text-[#9F3E16] text-xs rounded-sm p-3.5 font-medium"
              >
                <X className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            className="w-full flex items-center justify-center gap-3 bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] rounded-sm py-3 px-5 text-xs font-semibold tracking-wide transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed mb-5"
            onClick={isSignUp ? handleGoogleSignUp : handleGoogleLogin}
            disabled={loading}
          >
            <img src="https://www.google.com/favicon.ico" alt="Google" className="w-4 h-4 rounded-full shrink-0" />
            <span>{loading ? 'Processing…' : `${isSignUp ? 'Sign up' : 'Sign in'} with Google`}</span>
          </button>

          <div className="flex items-center gap-3 mb-5">
            <div className="flex-1 h-px bg-[#D6D0C4]" />
            <span className="font-mono text-[10px] uppercase tracking-widest font-semibold text-[#524C44]">
              or email
            </span>
            <div className="flex-1 h-px bg-[#D6D0C4]" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider font-medium text-[#524C44] mb-1.5">
                Email Address
              </label>
              <input
                className="w-full bg-[#F8F6F1] border border-[#D6D0C4] focus:border-[#C55221] focus:bg-[#FFFEFB] rounded-sm px-3.5 py-2.5 text-sm text-[#1A1715] placeholder-[#524C44]/50 outline-none transition-colors"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider font-medium text-[#524C44] mb-1.5">
                Password
              </label>
              <input
                className="w-full bg-[#F8F6F1] border border-[#D6D0C4] focus:border-[#C55221] focus:bg-[#FFFEFB] rounded-sm px-3.5 py-2.5 text-sm text-[#1A1715] placeholder-[#524C44]/50 outline-none transition-colors"
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#C55221] hover:bg-[#9F3E16] text-white rounded-sm py-3 px-5 text-xs font-mono uppercase tracking-wider font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
              >
                <span>{loading ? 'Processing…' : (isSignUp ? 'Create Account' : 'Sign In')}</span>
                {!loading && <ArrowRight className="w-3.5 h-3.5" />}
              </button>
              {isSignUp && (
                <p className="text-center text-xs text-[#524C44] mt-3">
                  By proceeding, you agree to our{' '}
                  <Link to="/?showTerms=true" className="text-[#C55221] underline underline-offset-2 hover:text-[#9F3E16] transition-colors">
                    Terms of Service
                  </Link>
                </p>
              )}
            </div>
          </form>

          <p className="text-center text-xs text-[#524C44] mt-6 pt-5 border-t border-[#D6D0C4]">
            {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={() => { setIsSignUp(!isSignUp); setError(null); }}
              className="text-[#C55221] font-semibold hover:text-[#9F3E16] underline underline-offset-2 ml-1 cursor-pointer bg-transparent border-none"
            >
              {isSignUp ? 'Sign in' : 'Create free account'}
            </button>
          </p>
        </motion.div>
      </div>
    </div>
  );
}