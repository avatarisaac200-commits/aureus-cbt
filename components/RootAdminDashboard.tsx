
import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { db, firebaseConfig } from '../firebase';
import { collection, getDocs, doc, deleteDoc, setDoc, updateDoc, query, where, limit, writeBatch } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { createUserWithEmailAndPassword, getAuth, sendEmailVerification } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import logo from '../assets/logo.png';
import { toast } from './ui/Toast';
import { confirmDialog } from './ui/ConfirmDialog';

interface RootAdminDashboardProps {
  user: User;
  onLogout: () => void;
  onSwitchToStudent: () => void;
  onSwitchToAdmin: () => void;
}

const RootAdminDashboard: React.FC<RootAdminDashboardProps> = ({ user, onLogout, onSwitchToStudent, onSwitchToAdmin }) => {
  const [admins, setAdmins] = useState<User[]>([]);
  const [verificationQueue, setVerificationQueue] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [clearingStrikes, setClearingStrikes] = useState(false);
  const [adminsLoaded, setAdminsLoaded] = useState(false);
  const [pendingLoaded, setPendingLoaded] = useState(false);
  
  const [newEmail, setNewEmail] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newName, setNewName] = useState('');

  const fetchAdmins = async () => {
    setLoading(true);
    try {
      const adminsSnap = await getDocs(query(collection(db, 'users'), where('role', '==', 'admin'), limit(100)));
      const filteredAdmins = adminsSnap.docs.map(d => ({ ...d.data(), id: d.id } as User));
      setAdmins(filteredAdmins);
      setAdminsLoaded(true);
    } catch (err) { 
      console.error("Error fetching admin list:", err); 
    } finally { 
      setLoading(false); 
    }
  };

  const fetchPendingVerification = async () => {
    setLoading(true);
    try {
      const pendingSnap = await getDocs(query(collection(db, 'users'), where('emailVerified', '==', false), limit(100)));
      const unverifiedUsers = pendingSnap.docs
        .map(d => ({ ...d.data(), id: d.id } as User))
        .filter(u => u.role !== 'root-admin');
      setVerificationQueue(unverifiedUsers);
      setPendingLoaded(true);
    } catch (err) {
      console.error("Error fetching pending verification list:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPendingVerification();
    fetchAdmins();
  }, []);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const secondaryApp = getApps().find(app => app.name === 'admin-create') || initializeApp(firebaseConfig, 'admin-create');
      const secondaryAuth = getAuth(secondaryApp);
      const res = await createUserWithEmailAndPassword(secondaryAuth, newEmail, newPass);
      await setDoc(doc(db, 'users', res.user.uid), { 
        id: res.user.uid, 
        name: newName, 
        email: newEmail, 
        role: 'admin',
        emailVerified: false
      });
      await sendEmailVerification(res.user);
      setNewEmail(''); setNewPass(''); setNewName(''); 
      fetchAdmins();
      toast.success('Administrator created', 'A verification email was sent.');
    } catch (err: any) { 
      toast.error('Create failed', err?.message || 'Could not create admin.'); 
    } finally { 
      setLoading(false); 
    }
  };

  const handleDeleteAdmin = async (id: string) => {
    const ok = await confirmDialog({
      title: 'Delete admin account?',
      message: 'This action cannot be undone.',
      confirmText: 'Delete',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'users', id));
      fetchAdmins();
      toast.success('Admin removed');
    } catch (err: any) {
      toast.error('Delete failed', err?.message || 'Failed to delete account.');
    }
  };

  const handleVerifyUser = async (target: User) => {
    const ok = await confirmDialog({
      title: 'Mark user as verified?',
      message: `Mark ${target.email} as verified?`,
      confirmText: 'Verify',
      variant: 'primary'
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'users', target.id), { emailVerified: true });
      setVerificationQueue(prev => prev.filter(u => u.id !== target.id));
      toast.success('User verified');
    } catch (err: any) {
      toast.error('Verification failed', err?.message || 'Failed to verify user.');
    }
  };

  const handleClearGlobalAttendanceStrikes = async () => {
    const ok = await confirmDialog({
      title: 'Clear all attendance strikes?',
      message: 'This will reset cumulative attendance strikes and remove every attendance blacklist entry for all users.',
      confirmText: 'Clear All',
      variant: 'danger'
    });
    if (!ok) return;

    setClearingStrikes(true);
    try {
      const [membersSnap, blacklistSnap] = await Promise.all([
        getDocs(query(collection(db, 'brainstormMembers'), limit(3000))),
        getDocs(query(collection(db, 'brainstormBlacklist'), limit(3000)))
      ]);

      let batch = writeBatch(db);
      let writes = 0;
      const flush = async () => {
        if (writes === 0) return;
        await batch.commit();
        batch = writeBatch(db);
        writes = 0;
      };

      for (const memberDoc of membersSnap.docs) {
        batch.set(doc(db, 'brainstormMembers', memberDoc.id), {
          strikeCount: 0,
          blacklisted: false,
          blacklistedAt: null,
          updatedAt: new Date().toISOString()
        }, { merge: true });
        writes += 1;
        if (writes >= 450) await flush();
      }

      for (const blacklistDoc of blacklistSnap.docs) {
        batch.delete(doc(db, 'brainstormBlacklist', blacklistDoc.id));
        writes += 1;
        if (writes >= 450) await flush();
      }

      await flush();
      toast.success('Attendance reset', 'All attendance strikes and blacklist entries were cleared.');
    } catch (err: any) {
      toast.error('Reset failed', err?.message || 'Could not clear attendance strikes.');
    } finally {
      setClearingStrikes(false);
    }
  };

  const inputClass = 'w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none';

  return (
    <div className="v2-page flex-1 w-full bg-slate-50 flex flex-col overflow-hidden min-h-0">
      <header className="v2-shell bg-white border-b border-slate-100 px-6 py-4 flex flex-col md:flex-row justify-between md:items-center gap-4 shrink-0 safe-top">
        <div className="flex items-center gap-4">
          <img src={logo} className="w-11 h-11" alt="Logo" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-600">Root admin</p>
            <h1 className="text-xl font-bold text-slate-900 leading-tight">Staff and system</h1>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={onSwitchToAdmin} className="px-4 py-2.5 text-sm font-semibold bg-slate-950 text-amber-500 rounded-xl">Open admin panel</button>
          <button onClick={onSwitchToStudent} className="px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Student view</button>
          <button onClick={onLogout} className="px-4 py-2.5 text-sm font-semibold text-red-600 border border-red-100 rounded-xl hover:bg-red-50">Log out</button>
        </div>
      </header>

      <div className="flex-1 p-6 md:p-10 v2-scroll safe-bottom">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-100 p-5">
              <p className="text-xs font-semibold text-slate-500">Admins</p>
              <p className="mt-1 text-3xl font-bold text-slate-900">{adminsLoaded ? admins.length : '–'}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-100 p-5">
              <p className="text-xs font-semibold text-slate-500">Awaiting verification</p>
              <p className={`mt-1 text-3xl font-bold ${verificationQueue.length > 0 ? 'text-amber-600' : 'text-slate-900'}`}>{pendingLoaded ? verificationQueue.length : '–'}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-100 p-5">
              <p className="text-xs font-semibold text-slate-500">Signed in as</p>
              <p className="mt-1 text-base font-bold text-slate-900 truncate">{user.name || user.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            <div className="bg-white p-7 rounded-2xl border border-slate-100 shadow-sm lg:sticky lg:top-0">
              <h2 className="text-lg font-bold text-slate-950">Add an admin</h2>
              <p className="mt-1 mb-5 text-sm text-slate-500">They get a verification email and can sign in straight away.</p>
              <form onSubmit={handleCreateAdmin} className="space-y-4" autoComplete="off">
                <div>
                  <label htmlFor="root-admin-name" className="block mb-1.5 text-xs font-semibold text-slate-600">Full name</label>
                  <input id="root-admin-name" name="new-admin-name" autoComplete="off" value={newName} onChange={e => setNewName(e.target.value)} className={inputClass} required />
                </div>
                <div>
                  <label htmlFor="root-admin-email" className="block mb-1.5 text-xs font-semibold text-slate-600">Email</label>
                  <input id="root-admin-email" name="new-admin-email" type="email" autoComplete="off" value={newEmail} onChange={e => setNewEmail(e.target.value)} className={inputClass} required />
                </div>
                <div>
                  <label htmlFor="root-admin-password" className="block mb-1.5 text-xs font-semibold text-slate-600">Temporary password</label>
                  <input id="root-admin-password" name="new-admin-password" type="password" autoComplete="new-password" minLength={6} value={newPass} onChange={e => setNewPass(e.target.value)} className={inputClass} required />
                </div>
                <button disabled={loading} className="w-full py-3.5 bg-slate-950 text-amber-500 rounded-xl font-bold text-sm disabled:opacity-50">Create admin</button>
              </form>
            </div>

            <div className="lg:col-span-2 space-y-8">
              <section className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h2 className="text-lg font-bold text-slate-950">Awaiting email verification</h2>
                  <button onClick={fetchPendingVerification} disabled={loading} className="px-3 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Refresh</button>
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {verificationQueue.map(account => (
                    <div key={account.id} className="flex items-center justify-between gap-3 border border-slate-100 rounded-xl px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{account.name || 'Unnamed user'}</p>
                        <p className="text-xs text-slate-500 truncate">{account.email} · {account.role}</p>
                      </div>
                      <button onClick={() => handleVerifyUser(account)} className="shrink-0 px-4 py-2 bg-slate-950 text-amber-500 rounded-xl font-semibold text-xs">Verify</button>
                    </div>
                  ))}
                  {verificationQueue.length === 0 && pendingLoaded && (
                    <p className="text-sm text-slate-400">Everyone is verified.</p>
                  )}
                  {!pendingLoaded && <p className="text-sm text-slate-400 animate-pulse">Loading…</p>}
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h2 className="text-lg font-bold text-slate-950">Admins</h2>
                  <button onClick={fetchAdmins} disabled={loading} className="px-3 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Refresh</button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {admins.map(admin => (
                    <div key={admin.id} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
                      <div className="w-11 h-11 shrink-0 rounded-full bg-amber-100 text-amber-700 font-bold flex items-center justify-center">
                        {(admin.name || admin.email || '?').trim().charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-950 truncate">{admin.name || 'Unnamed admin'}</p>
                        <p className="text-xs text-slate-500 truncate">{admin.email}</p>
                      </div>
                      <button onClick={() => handleDeleteAdmin(admin.id)} className="shrink-0 text-xs font-semibold text-red-500 hover:underline">Remove</button>
                    </div>
                  ))}
                  {admins.length === 0 && adminsLoaded && (
                    <p className="col-span-full text-sm text-slate-400">No admins registered yet.</p>
                  )}
                  {!adminsLoaded && <p className="col-span-full text-sm text-slate-400 animate-pulse">Loading…</p>}
                </div>
              </section>

              <section className="rounded-2xl border border-red-200 bg-[#fff5f5] p-6">
                <h2 className="text-lg font-bold text-red-700">Danger zone</h2>
                <div className="mt-3 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Clear all attendance strikes</p>
                    <p className="text-sm text-slate-600">Resets every strike count and empties the attendance blacklist for all users.</p>
                  </div>
                  <button
                    onClick={handleClearGlobalAttendanceStrikes}
                    disabled={clearingStrikes}
                    className="shrink-0 px-5 py-3 bg-red-600 text-white rounded-xl font-bold text-sm hover:bg-red-700 disabled:opacity-40"
                  >
                    {clearingStrikes ? 'Working…' : 'Clear strikes'}
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RootAdminDashboard;

