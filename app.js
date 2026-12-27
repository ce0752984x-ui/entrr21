
const ALL_MODULES = ['dashboard','messagerie','carnet','blog','ressources','agenda','communautes','sondages','annuaire','administration','blocage','moncompte','services','menu'];
const ROLE_RANK = { admin:100, direction:80, cpe:60, professeur:40, parent:20, eleve:10 };
const PERMS_VERSION = 4;

const DEFAULT_PERMISSIONS = {
  eleve:      ['dashboard','messagerie','carnet','blog','ressources','agenda','communautes','sondages','annuaire','moncompte','services','menu'],
  parent:     ['dashboard','messagerie','carnet','blog','agenda','annuaire','moncompte','services','menu'],
  professeur: ['dashboard','messagerie','carnet','blog','ressources','agenda','communautes','sondages','annuaire','moncompte','services','menu'],
  cpe:        ['dashboard','messagerie','carnet','blog','agenda','annuaire','sondages','moncompte','services','menu'],
  direction:  ['dashboard','messagerie','carnet','blog','ressources','agenda','communautes','sondages','annuaire','administration','blocage','moncompte','services','menu'],
  admin:      ['dashboard','messagerie','carnet','blog','ressources','agenda','communautes','sondages','annuaire','administration','blocage','moncompte','services','menu']
};

const state = {
  authMode: null, currentProfile: null, currentRole: null,
  currentPage: 'dashboard', permissions: null, msgSettings: null,
  pageContext: {}, unsubMessages: null, unsubPosts: null, unsubGroups: null,
  paginationLimit: 20, activeMsgTab: 'inbox',
  msgSearch: '',
  msgViewMode: 'list',
  selectedCarnetStudent: null,
  cached: {
    messages: [], groupMessages: [], groups: [], posts: [], resources: [], agenda: [], communities: [],
    surveys: [], accounts: [], destGroups: [], logs: [], settings: {}, carnet_entries: [],
    maintenance: {active:false,message:'',blockedModules:[],blockedRoles:[],scheduled:null},
    services: [], functions: [], menu: { image: null }, widgetOrder: [],
    flashMessage: { active: false, title: '', text: '', color: 'bleu' },
    resSettings: { columns: ['title','matiere','classe','category','file'], categories: ['Cours','Exercices','Corrigés','Autres'], matieres: ['Mathématiques','Français','Histoire-Géo','Anglais','SVT','Physique-Chimie','EPS','Arts','Musique','Technologie'] }
  }
};

// IMPORTANT : Exposition de 'state' à la fenêtre globale pour le diagnostic et les fonctions onclick
window.state = state;

window.addEventListener('online', () => document.body.classList.remove('offline'));
window.addEventListener('offline', () => document.body.classList.add('offline'));

function escapeHtml(s) { if (s == null) return ''; return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function escapeAttr(s) { return escapeHtml(s); }
function stripHTML(html) { const t = document.createElement('div'); t.innerHTML = html || ''; return t.textContent || t.innerText || ''; }

function getRoleLabel(role) { return { eleve:'Élève', parent:'Parent', professeur:'Professeur', cpe:'CPE / Vie scolaire', direction:'Direction', admin:'Administrateur' }[role] || role; }
function hasRank(r) { return (ROLE_RANK[state.currentRole] || 0) >= (ROLE_RANK[r] || 0); }
function canManageRole(r) { return (ROLE_RANK[state.currentRole] || 0) > (ROLE_RANK[r] || 0); }
function isSelf(id) { return state.currentProfile && state.currentProfile.id === id; }

function withTimeout(promise, ms = 10000) {
  return Promise.race([ promise, new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_NETWORK')), ms)) ]);
}

async function compressImage(file, maxWidth = 1200, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ratio = Math.min(1, maxWidth / img.width);
        canvas.width = img.width * ratio;
        canvas.height = img.height * ratio;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function initTheme() {
  const theme = localStorage.getItem('educ75_theme') || 'light';
  document.documentElement.setAttribute('data-theme', theme);
  const icon = document.getElementById('theme-icon');
  if (!icon) return;
  if (theme === 'dark') {
    icon.innerHTML = '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>';
  } else {
    icon.innerHTML = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }
}
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('educ75_theme', next);
  initTheme();
}

function initPWA() {
  const manifest = {
    name: "Educ75 ENT", short_name: "Educ75", start_url: ".", display: "standalone",
    background_color: "#0B2C5C", theme_color: "#0B2C5C",
    icons: [{ src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230B2C5C'/%3E%3Cpath d='M18 22H46V26H18V22Z' fill='%23FFFFFF'/%3E%3Ccircle cx='46' cy='44' r='8' fill='%2310B981'/%3E%3C/svg%3E", sizes: "192x192", type: "image/svg+xml" }]
  };
  const blob = new Blob([JSON.stringify(manifest)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('link');
  link.rel = 'manifest'; link.href = url;
  document.head.appendChild(link);
  if ('serviceWorker' in navigator) {
    const swCode = `self.addEventListener('install', e => self.skipWaiting()); self.addEventListener('activate', e => self.clients.claim()); self.addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(fetch(e.request).catch(() => caches.match(e.request))); });`;
    const swBlob = new Blob([swCode], {type: 'application/javascript'});
    const swUrl = URL.createObjectURL(swBlob);
    navigator.serviceWorker.register(swUrl).catch(err => console.warn('SW registration failed', err));
  }
}

const F = () => window.fdb;
const DB = () => window.fbDb;

async function fsGet(col) { const snap = await F().getDocs(F().collection(DB(), col)); return snap.docs.map(d => ({ _id: d.id, ...d.data() })); }
async function fsGetDoc(col, id) { const snap = await F().getDoc(F().doc(DB(), col, id)); return snap.exists() ? { _id: snap.id, ...snap.data() } : null; }
async function fsSet(col, id, data) { await F().setDoc(F().doc(DB(), col, id), { ...data, _updatedAt: F().serverTimestamp() }, { merge: true }); }
async function fsAdd(col, data) { const ref = await F().addDoc(F().collection(DB(), col), { ...data, _createdAt: F().serverTimestamp() }); return ref.id; }
async function fsDel(col, id) { await F().deleteDoc(F().doc(DB(), col, id)); }

async function loadAll() {
  const p = state.currentProfile;
  const qMsg = F().query(F().collection(DB(), 'messages'), F().where('to', '==', p.id), F().orderBy('date', 'desc'), F().limit(state.paginationLimit));
  const msgSnap = await F().getDocs(qMsg);
  state.cached.messages = msgSnap.docs.map(d => ({ _id: d.id, ...d.data() }));

  const qGroupMsg = F().query(F().collection(DB(), 'groupMessages'), F().orderBy('date', 'desc'), F().limit(100));
  const groupMsgSnap = await F().getDocs(qGroupMsg);
  state.cached.groupMessages = groupMsgSnap.docs.map(d => ({ _id: d.id, ...d.data() }));

  const qPosts = F().query(F().collection(DB(), 'posts'), F().orderBy('date', 'desc'), F().limit(10));
  const postsSnap = await F().getDocs(qPosts);
  state.cached.posts = postsSnap.docs.map(d => ({ _id: d.id, ...d.data() }));

  // Charger le carnet de correspondance
  let qCarnet;
  if (state.currentRole === 'eleve' || state.currentRole === 'parent') {
    qCarnet = F().query(F().collection(DB(), 'carnet_entries'), F().where('studentId', '==', p.id), F().orderBy('date', 'desc'), F().limit(50));
  } else {
    qCarnet = F().query(F().collection(DB(), 'carnet_entries'), F().orderBy('date', 'desc'), F().limit(100));
  }
  const carnetSnap = await F().getDocs(qCarnet);
  state.cached.carnet_entries = carnetSnap.docs.map(d => ({ _id: d.id, ...d.data() }));

  const [resources, agenda, communities, surveys, accounts, destGroups, logs, settingsArr, maintArr, services, functionsArr, resSets, menuDoc, groupsArr, flashArr] = await Promise.all([
    fsGet('resources'), fsGet('agenda'), fsGet('communities'), fsGet('surveys'), 
    fsGet('accounts'), fsGet('destGroups'), fsGet('activityLogs').catch(() => []), 
    fsGet('settings'), fsGet('maintenance'), fsGet('services'), fsGet('functions'),
    fsGetDoc('settings', 'resources'), fsGetDoc('settings', 'menu'), fsGet('groups'),
    fsGet('flashMessage')
  ]);
  
  state.cached.resources = resources.sort((a,b)=>(b.date||0)-(a.date||0));
  state.cached.agenda = agenda.sort((a,b)=>(a.date||'').localeCompare(b.date||''));
  state.cached.communities = communities;
  state.cached.surveys = surveys.sort((a,b)=>(b.date||0)-(a.date||0));
  state.cached.accounts = accounts;
  state.cached.destGroups = destGroups;
  state.cached.groups = groupsArr.filter(g => (g.members||[]).includes(p.id) || state.currentRole === 'admin');
  state.cached.logs = logs.sort((a,b)=>(b.timestamp||0)-(a.timestamp||0));
  state.cached.settings = settingsArr[0] || { _id:'main', nom:'Collège Educ75' };
  
  // Correction bug : Initialisation de blockedRoles
  const maintData = maintArr[0] || { active:false, message:'', blockedModules:[], scheduled:null };
  if (!maintData.blockedRoles) maintData.blockedRoles = [];
  state.cached.maintenance = maintData;

  state.cached.services = services;
  state.cached.functions = functionsArr.length > 0 ? functionsArr[0].list : ['Principal', 'Proviseur', 'Secrétaire'];
  if (resSets) state.cached.resSettings = resSets;
  state.cached.menu = menuDoc || { image: null };
  state.cached.flashMessage = flashArr[0] || { active: false, title: '', text: '', color: 'bleu' };
  try { state.cached.widgetOrder = JSON.parse(localStorage.getItem('educ75_widgets') || '[]'); } catch(e) { state.cached.widgetOrder = []; }
}

function setupRealtimeListeners() {
  const p = state.currentProfile;
  if (!p) return;

  const qMsg = F().query(F().collection(DB(), 'messages'), F().where('to', '==', p.id), F().orderBy('date', 'desc'), F().limit(state.paginationLimit));
  if (state.unsubMessages) state.unsubMessages();
  state.unsubMessages = F().onSnapshot(qMsg, (snap) => {
    let hasNewMessage = false;
    snap.docChanges().forEach((change) => {
      if (change.type === 'added') {
        const data = change.doc.data();
        if (Date.now() - data.date < 5000) { 
          hasNewMessage = true; 
          showToast(`📩 Nouveau message de ${data.fromName}`, 'info');
        }
      }
    });
    state.cached.messages = snap.docs.map(d => ({ _id: d.id, ...d.data() }));
    updateSidebar();
    if (state.currentPage === 'messagerie' && !state.pageContext.openMessageId && !state.pageContext.compose && state.activeMsgTab === 'inbox' && hasNewMessage) renderMessagerie();
  });

  const qCarnet = F().query(F().collection(DB(), 'carnet_entries'), F().orderBy('date', 'desc'), F().limit(50));
  F().onSnapshot(qCarnet, (snap) => {
    state.cached.carnet_entries = snap.docs.map(d => ({ _id: d.id, ...d.data() }));
    if (state.currentPage === 'carnet') renderCarnet();
    if (state.currentPage === 'dashboard') renderDashboard();
  });
}

async function fsGetPermissions() {
  if (state.permissions) return state.permissions;
  const p = await fsGetDoc('settings', 'permissions');
  let perms = (p && p.perms) ? p.perms : JSON.parse(JSON.stringify(DEFAULT_PERMISSIONS));
  const storedVersion = (p && p.version) || 1;
  if (storedVersion < PERMS_VERSION) {
    for (const role of Object.keys(DEFAULT_PERMISSIONS)) {
      if (!perms[role]) perms[role] = [];
      if (!perms[role].includes('menu')) perms[role].push('menu');
      if (!perms[role].includes('carnet')) perms[role].push('carnet');
    }
    try { await fsSet('settings', 'permissions', { perms, version: PERMS_VERSION }); } catch(e) {}
  }
  state.permissions = perms;
  return perms;
}
async function fsSavePermissions(perms) { await fsSet('settings', 'permissions', { perms, version: PERMS_VERSION }); state.permissions = perms; }

async function fsGetMsgSettings() {
  if (state.msgSettings) return state.msgSettings;
  const s = await fsGetDoc('settings', 'msgSettings');
  state.msgSettings = (s && s.data) ? s.data : {
    enabled:true, allowInternal:true, allowExternal:false, allowAttachments:true,
    maxAttachmentSize:1048576, allowSignature:true, allowDrafts:true,
    allowStudentToStudent:false, autoReply:'', moderationMode:false, maxRecipients:50, retentionDays:365, templates:[]
  };
  return state.msgSettings;
}
async function fsSaveMsgSettings(data) { await fsSet('settings', 'msgSettings', { data }); state.msgSettings = data; }

async function logAction(action, details) {
  try {
    await fsAdd('activityLogs', {
      action, details, user: state.currentProfile?.id || 'system',
      userName: state.currentProfile ? `${state.currentProfile.prenom || ''} ${state.currentProfile.nom || ''}`.trim() : 'Système',
      date: new Date().toLocaleString('fr-FR'), timestamp: Date.now()
    });
  } catch(e) { console.warn('log failed', e); }
}

async function hasModule(m) {
  if (!state.currentRole) return false;
  const perms = await fsGetPermissions();
  return (perms[state.currentRole] || []).includes(m);
}

document.addEventListener('DOMContentLoaded', async () => {
  initTheme(); initPWA(); setupLogin(); setupModal(); setupMobileMenu(); setupThemeToggle(); checkMaintenanceOnLoad();
  if (window.fbGetRedirectResult) {
    try {
      const result = await window.fbGetRedirectResult(window.fbAuth);
      if (result && result.user) {
        const acc = await fsGetDoc('accounts', result.user.email.split('@')[0]);
        if (acc) activateAccount(acc, 'firebase');
      }
    } catch(e) { console.warn('Redirect result error', e); }
  }
});

function setupThemeToggle() { document.getElementById('theme-toggle').addEventListener('click', toggleTheme); }

async function checkMaintenanceOnLoad() {
  try {
    const m = await fsGetDoc('maintenance', 'main');
    if (m && (m.active || m.scheduled)) {
      const el = document.getElementById('login-maintenance-notice');
      el.classList.remove('hidden');
      if (m.active) {
          el.innerHTML = `⚠️ <strong>Maintenance :</strong> ${escapeHtml(m.message || 'L\'ENT est temporairement indisponible.')}`;
      } else if (m.scheduled) {
          el.innerHTML = `📅 <strong>Maintenance programmée :</strong> ${new Date(m.scheduled.start).toLocaleString('fr-FR')}`;
      }
    }
  } catch(e) { console.warn(e); }
}

function setupLogin() {
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault(); hideError();
    const id = document.getElementById('login-id').value.trim().toLowerCase();
    const pwd = document.getElementById('login-password').value;
    if (!id || !pwd) { showError('Remplissez tous les champs.'); return; }
    const btn = document.getElementById('login-submit');
    btn.disabled = true; btn.textContent = 'Connexion…';
    try {
      const m = await fsGetDoc('maintenance', 'main').catch(() => null);
      const acc = await fsGetDoc('accounts', id);
      if (!acc) { showError('Identifiant inconnu.'); return; }
      if (acc.active === false) { showError('Compte désactivé.'); return; }
      if (acc.password !== pwd) { showError('Mot de passe incorrect.'); return; }
      
      // Vérification de la maintenance
      if (m && (m.active || (m.scheduled && m.scheduled.start <= Date.now() && m.scheduled.end >= Date.now())) && acc.role !== 'admin') {
         if (!m.blockedRoles || m.blockedRoles.length === 0 || m.blockedRoles.includes(acc.role)) {
             showError('ENT en maintenance. ' + (m.message || '')); return;
         }
      }
      
      await activateAccount(acc, 'firestore');
    } catch (err) { console.error(err); showError('Erreur de connexion ou réseau trop lent.'); } 
    finally { btn.disabled = false; btn.textContent = 'Se connecter'; }
  });
}

async function activateAccount(acc, mode) {
  state.authMode = mode; state.currentProfile = acc; state.currentRole = acc.role;
  state.permissions = null; state.msgSettings = null; state.paginationLimit = 20;
  try { await fsSet('accounts', acc._id || acc.id, { lastLogin: new Date().toISOString() }); } catch(e) {}
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-screen').classList.add('active');
  const content = document.getElementById('content-area');
  content.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p class="text-sm text-muted">Chargement…</p></div>`;
  try {
    await withTimeout(loadAll(), 15000);
    state.permissions = await withTimeout(fsGetPermissions(), 5000);
    state.msgSettings = await withTimeout(fsGetMsgSettings(), 5000);
    if (!state.permissions[state.currentRole] || !state.permissions[state.currentRole].includes('dashboard')) throw new Error("Votre compte n'a pas les permissions nécessaires.");
    updateUserUI(); await updateSidebar(); state.currentPage = 'dashboard'; renderPage('dashboard'); setupRealtimeListeners();
    if ("Notification" in window && Notification.permission === "default") { try { Notification.requestPermission(); } catch(e) {} }
  } catch (err) {
    console.error('Erreur:', err);
    let msg = "Impossible de charger vos données.";
    if (err.message === 'TIMEOUT_NETWORK') msg = "La connexion est trop lente. Vérifiez votre réseau et réessayez.";
    content.innerHTML = `<div class="loading-screen" style="text-align:center;padding:40px;"><p style="color:var(--rouge);font-size:18px;font-weight:800;margin-bottom:12px;">Erreur de connexion</p><p style="color:var(--gris-moyen);font-size:14px;margin-bottom:24px;">${msg}</p><button class="btn btn-primary" onclick="location.reload()">🔄 Réessayer</button><button class="btn btn-outline" onclick="handleLogout()" style="margin-left:12px;">Retour</button></div>`;
  }
}

function showLoginScreen() {
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('app-screen').classList.remove('active');
  state.currentProfile = null; state.currentRole = null; state.authMode = null;
  state.permissions = null; state.msgSettings = null;
  if (state.unsubMessages) { state.unsubMessages(); state.unsubMessages = null; }
  if (state.unsubPosts) { state.unsubPosts(); state.unsubPosts = null; }
  if (state.unsubGroups) { state.unsubGroups(); state.unsubGroups = null; }
}

function updateUserUI() {
  const p = state.currentProfile; if (!p) return;
  document.getElementById('user-name').textContent = `${p.prenom || ''} ${p.nom || ''}`.trim() || p.id;
  const roleText = getRoleLabel(state.currentRole) + (p.type==='externe'?' • externe':'') + (p.fonction ? ` • ${p.fonction}` : '');
  document.getElementById('user-role').innerHTML = roleText;
  document.getElementById('user-avatar').textContent = ((p.prenom?.[0]||'?') + (p.nom?.[0]||'')).toUpperCase();
  document.getElementById('sidebar-role-label').textContent = getRoleLabel(state.currentRole);
}

function showError(msg) { const el = document.getElementById('login-error'); el.textContent = msg; el.classList.add('visible'); }
function hideError() { document.getElementById('login-error').classList.remove('visible'); }

async function handleLogout() {
  try { if (state.authMode === 'firebase') await window.fbSignOut(window.fbAuth); } catch(e){}
  logAction('LOGOUT', ''); showLoginScreen();
  document.getElementById('login-id').value = ''; document.getElementById('login-password').value = '';
}

const ICONS = {
  dashboard:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  messagerie:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  carnet:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M12 7v6M9 10h6"/></svg>',
  blog:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6z"/></svg>',
  ressources:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg>',
  agenda:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  communautes:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  sondages:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  annuaire:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  administration:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  blocage:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  moncompte:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  services:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/></svg>',
  menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/></svg>'
};
const NAV_LABELS = { dashboard:'Tableau de bord', messagerie:'Messagerie', carnet:'Carnet de Correspondance', blog:'Actualités', ressources:'Ressources', agenda:'Agenda', communautes:'Communautés', sondages:'Sondages', annuaire:'Annuaire', administration:'Administration', blocage:'Blocage & Maintenance', moncompte:'Mon compte', services:'Services & Liens', menu:'Menu Cantine' };
const NAV_SECTIONS = { principal:['dashboard','messagerie','carnet','blog','agenda'], pedagogie:['ressources','communautes','sondages'], vie:['annuaire','services','menu'], admin:['administration','blocage'], perso:['moncompte'] };

async function updateSidebar() {
  const nav = document.getElementById('sidebar-nav');
  const perms = await fsGetPermissions();
  const modules = perms[state.currentRole] || [];
  let html = '';
  Object.entries(NAV_SECTIONS).forEach(([sec, items]) => {
    const visible = items.filter(k => modules.includes(k));
    if (!visible.length) return;
    const labels = { principal:'Principal', pedagogie:'Pédagogie', vie:'Services & Annuaire', admin:'Administration', perso:'Personnel' };
    html += `<div class="nav-section-label">${labels[sec]}</div>`;
    visible.forEach(key => {
      let badge = 0;
      if (key === 'messagerie') badge = getUnreadCount();
      if (key === 'carnet' && state.currentRole === 'eleve') badge = state.cached.carnet_entries.filter(c => c.studentId === state.currentProfile.id && !c.read).length;
      
      html += `<button class="nav-item ${state.currentPage === key ? 'active' : ''}" data-page="${key}">${ICONS[key]||''}<span>${NAV_LABELS[key]}</span>${badge > 0 ? `<span class="nav-badge">${badge}</span>` : ''}</button>`;
    });
  });
  nav.innerHTML = html;
  nav.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      navigateTo(btn.dataset.page);
      if (window.innerWidth <= 1024) {
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('sidebar-overlay').classList.remove('active');
        document.getElementById('mobile-icon').innerHTML = '<path d="M3 6h18M3 12h18M3 18h18"/>';
      }
    });
  });
  const m = state.cached.maintenance;
  document.getElementById('sidebar-maintenance').classList.toggle('hidden', !m.active && !m.scheduled);
}

function getUnreadCount() { if (!state.currentProfile) return 0; return state.cached.messages.filter(m => m.to === state.currentProfile.id && !m.read && m.folder === 'inbox').length; }

async function navigateTo(page, context = {}) {
  if (page !== 'search' && !(await hasModule(page))) { showToast('Accès refusé.', 'error'); return; }
  state.currentPage = page; state.pageContext = context; await updateSidebar(); renderPage(page);
}

function renderPage(page) {
  const content = document.getElementById('content-area');
  content.innerHTML = '';
  
  if (state.cached.flashMessage && state.cached.flashMessage.active && state.cached.flashMessage.text) {
    let bg = 'var(--bleu-accent)';
    if (state.cached.flashMessage.color === 'rouge') bg = 'var(--rouge)';
    else if (state.cached.flashMessage.color === 'vert') bg = 'var(--vert)';
    else if (state.cached.flashMessage.color === 'orange') bg = 'var(--orange)';
    else if (state.cached.flashMessage.color === 'violet') bg = 'var(--violet)';
    
    const banner = document.createElement('div');
    banner.style.cssText = `background:${bg};color:white;padding:16px 24px;margin:24px 32px 0;border-radius:12px;font-weight:500;box-shadow:var(--ombre-sm);display:flex;justify-content:space-between;align-items:flex-start;gap:16px;animation:fadeIn .3s ease;`;
    banner.innerHTML = `<div style="flex:1;"><strong style="font-size:16px;display:block;margin-bottom:4px;">${escapeHtml(state.cached.flashMessage.title)}</strong><span style="font-size:14px;">${escapeHtml(state.cached.flashMessage.text)}</span></div><button onclick="this.parentElement.remove()" style="background:rgba(255,255,255,0.2);border:none;color:white;font-size:20px;width:32px;height:32px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;">&times;</button>`;
    content.appendChild(banner);
  }

  showMaintenanceBanner();
  const pageWrapper = document.createElement('div');
  pageWrapper.id = 'page-wrapper';
  content.appendChild(pageWrapper);

  switch(page) {
    case 'dashboard': renderDashboard(); break;
    case 'messagerie': renderMessagerie(); break;
    case 'carnet': renderCarnet(); break;
    case 'blog': renderBlog(); break;
    case 'ressources': renderRessources(); break;
    case 'agenda': renderAgenda(); break;
    case 'communautes': renderCommunautes(); break;
    case 'sondages': renderSondages(); break;
    case 'annuaire': renderAnnuaire(); break;
    case 'administration': renderAdministration(); break;
    case 'blocage': renderBlocage(); break;
    case 'moncompte': renderMonCompte(); break;
    case 'services': renderServices(); break;
    case 'menu': renderMenu(); break;
    case 'search': renderSearch(); break;
    default: renderDashboard();
  }
}

function showMaintenanceBanner() {
  const m = state.cached.maintenance;
  if (state.currentRole === 'admin') return;
  
  let isBlocked = m.active;
  if (m.scheduled && m.scheduled.start <= Date.now() && m.scheduled.end >= Date.now()) isBlocked = true;
  
  if (!isBlocked) return;
  if (m.blockedRoles && m.blockedRoles.length > 0 && !m.blockedRoles.includes(state.currentRole)) return;

  const content = document.getElementById('content-area');
  const banner = document.createElement('div');
  banner.className = 'maintenance-banner active';
  
  let msg = m.message || 'L\'ENT est en maintenance.';
  if (m.scheduled) {
      const remaining = Math.max(0, m.scheduled.end - Date.now());
      const mins = Math.ceil(remaining / 60000);
      msg += ` (Fin prévue dans ~${mins} min)`;
  }
  
  banner.innerHTML = `<strong>⚠️ Maintenance</strong><span>${escapeHtml(msg)}</span>`;
  content.appendChild(banner);
}

class RichEditor {
  constructor(container) { this.container = container; this.editor = container.querySelector('.rte-editor'); this.init(); }
  init() {
    const toolbar = this.container.querySelector('.rte-toolbar');
    toolbar.querySelectorAll('.rte-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { 
        e.preventDefault(); 
        if(btn.dataset.cmd === 'insertTable') {
          const html = prompt('Nombre de lignes,colonnes (ex: 2,3)');
          if(html) {
             const [r,c] = html.split(',');
             let table = '<table><tbody>';
             for(let i=0; i<parseInt(r); i++) {
                 table += '<tr>';
                 for(let j=0; j<parseInt(c); j++) table += '<td>&nbsp;</td>';
                 table += '</tr>';
             }
             table += '</tbody></table>';
             document.execCommand('insertHTML', false, table);
          }
        } else if(btn.dataset.cmd === 'foreColor') {
           document.execCommand('foreColor', false, btn.dataset.val);
        } else {
           document.execCommand(btn.dataset.cmd, false, btn.dataset.val || null);
        }
        this.updateToolbar(); this.editor.focus(); 
      });
    });
    this.editor.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  }
  updateToolbar() { this.container.querySelectorAll('.rte-btn').forEach(btn => { try { btn.classList.toggle('active', document.queryCommandState(btn.dataset.cmd)); } catch {} }); }
  getHTML() { return this.editor.innerHTML; }
  setHTML(html) { this.editor.innerHTML = html || ''; }
}
function createEditorHTML(placeholder = 'Écrivez…') {
  return `<div class="rte"><div class="rte-toolbar">
    <button type="button" class="rte-btn" data-cmd="bold"><b>B</b></button>
    <button type="button" class="rte-btn" data-cmd="italic"><i>I</i></button>
    <button type="button" class="rte-btn" data-cmd="underline"><u>U</u></button>
    <button type="button" class="rte-btn" data-cmd="insertUnorderedList">•</button>
    <button type="button" class="rte-btn" data-cmd="insertOrderedList">1.</button>
    <button type="button" class="rte-btn" data-cmd="formatBlock" data-val="h2">H2</button>
    <button type="button" class="rte-btn" data-cmd="formatBlock" data-val="p">¶</button>
    <button type="button" class="rte-btn" data-cmd="insertTable">📊</button>
    <button type="button" class="rte-btn" data-cmd="foreColor" data-val="#EF4444" style="color:#EF4444;">A</button>
    <button type="button" class="rte-btn" data-cmd="foreColor" data-val="#3B82F6" style="color:#3B82F6;">A</button>
    <button type="button" class="rte-btn" data-cmd="createLink" onclick="let url = prompt('Lien URL :'); if(url) document.execCommand('createLink', false, url);">🔗</button>
    <button type="button" class="rte-btn" data-cmd="removeFormat">⌫</button>
    </div><div class="rte-editor" contenteditable="true" data-placeholder="${escapeAttr(placeholder)}"></div></div>`;
}

// ---------------- MODULE CARNET DE CORRESPONDANCE ----------------
function renderCarnet() {
  const content = document.getElementById('page-wrapper');
  const isStaff = ['professeur', 'cpe', 'direction', 'admin'].includes(state.currentRole);
  
  if (!isStaff) {
    // VUE ELEVE / PARENT
    const myEntries = state.cached.carnet_entries.filter(c => c.studentId === state.currentProfile.id);
    
    // Marquer comme lu automatiquement via Batch (Plus performant)
    const unreadEntries = myEntries.filter(e => !e.read);
    if (unreadEntries.length > 0) {
        const batch = F().writeBatch(DB());
        unreadEntries.forEach(e => {
            batch.update(F().doc(DB(), 'carnet_entries', e._id), { read: true, readAt: Date.now() });
            e.read = true; // maj locale
        });
        batch.commit().catch(console.error);
    }

    content.innerHTML = `
      <div class="page">
        <div class="page-header">
          <div><h2>Mon Carnet de Correspondance</h2><p>Observations et mots de vos professeurs</p></div>
        </div>
        <div class="page-body">
          <div class="carnet-timeline">
            ${myEntries.length ? myEntries.map(e => `
              <div class="carnet-card">
                <div class="carnet-card-header">
                  <div>
                    <span class="carnet-badge ${e.type}">${e.type.toUpperCase()}</span>
                    <strong style="display:block; margin-top:8px; font-size:16px;">De : ${escapeHtml(e.authorName)}</strong>
                  </div>
                  <span style="font-size:12px; color:var(--gris-moyen);">${new Date(e.date).toLocaleString('fr-FR')}</span>
                </div>
                <div class="carnet-content">${e.content}</div>
                <div class="carnet-footer">
                  <span style="color:var(--vert); font-weight:700;">✓ Lu</span>
                </div>
              </div>
            `).join('') : '<div class="text-center text-muted p-4">Votre carnet est vierge. Félicitations !</div>'}
          </div>
        </div>
      </div>
    `;
    return;
  }

  // VUE PERSONNEL
  const students = state.cached.accounts.filter(a => a.role === 'eleve').sort((a,b) => (a.nom||'').localeCompare(b.nom||''));
  if (!state.selectedCarnetStudent && students.length > 0) state.selectedCarnetStudent = students[0].id;

  const selectedStudent = students.find(s => s.id === state.selectedCarnetStudent);
  const studentEntries = state.cached.carnet_entries.filter(c => c.studentId === state.selectedCarnetStudent);

  content.innerHTML = `
    <div class="page">
      <div class="page-header">
        <div><h2>Carnet de Correspondance</h2><p>Gérez les observations des élèves</p></div>
        ${selectedStudent ? `<button class="btn btn-primary" id="add-carnet-btn">+ Ajouter une observation</button>` : ''}
      </div>
      <div class="page-body">
        <div class="carnet-container">
          <!-- Liste des élèves -->
          <div class="carnet-student-list">
            <input type="text" id="carnet-search-student" placeholder="Rechercher un élève…">
            <div class="list" id="carnet-student-list-inner">
              ${students.map(s => `
                <div class="carnet-student-item ${state.selectedCarnetStudent === s.id ? 'active' : ''}" data-select-student="${escapeAttr(s.id)}">
                  <div style="font-weight:700;">${escapeHtml(s.nom)} ${escapeHtml(s.prenom)}</div>
                  <div style="font-size:11px; color:var(--gris-moyen);">${escapeHtml(s.classe || 'Sans classe')}</div>
                </div>
              `).join('')}
            </div>
          </div>
          
          <!-- Timeline de l'élève -->
          <div class="carnet-timeline" id="carnet-timeline-inner">
            ${selectedStudent ? studentEntries.map(e => `
              <div class="carnet-card">
                <div class="carnet-card-header">
                  <div>
                    <span class="carnet-badge ${e.type}">${e.type.toUpperCase()}</span>
                    <strong style="display:block; margin-top:8px; font-size:16px;">Par : ${escapeHtml(e.authorName)}</strong>
                  </div>
                  <span style="font-size:12px; color:var(--gris-moyen);">${new Date(e.date).toLocaleString('fr-FR')}</span>
                </div>
                <div class="carnet-content">${e.content}</div>
                <div class="carnet-footer">
                  ${e.read 
                    ? `<span style="color:var(--vert); font-weight:700;">✓✓ Lu par l'élève le ${new Date(e.readAt).toLocaleDateString('fr-FR')}</span>` 
                    : `<span style="color:var(--orange); font-weight:700;">⏳ En attente de lecture</span>`}
                  <button class="btn btn-xs btn-ghost" style="color:var(--rouge);" onclick="deleteCarnetEntry('${e._id}')">🗑️</button>
                </div>
              </div>
            `).join('') : '<div class="text-center text-muted p-4">Aucune observation pour cet élève.</div>'}
          </div>
        </div>
      </div>
    </div>
  `;

  // Events
  document.getElementById('carnet-search-student').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    document.querySelectorAll('.carnet-student-item').forEach(el => {
      el.style.display = el.textContent.toLowerCase().includes(q) ? 'block' : 'none';
    });
  });

  content.querySelectorAll('[data-select-student]').forEach(el => el.addEventListener('click', () => {
    state.selectedCarnetStudent = el.dataset.selectStudent;
    renderCarnet();
  }));

  document.getElementById('add-carnet-btn')?.addEventListener('click', () => {
    openModal(`Nouvelle observation pour ${selectedStudent.nom} ${selectedStudent.prenom}`, `
      <div class="form-group mb-4">
        <label>Type d'observation</label>
        <select id="carnet-type">
          <option value="observation">Observation générale</option>
          <option value="convocation">Convocation</option>
          <option value="retard">Retard / Absence</option>
          <option value="felicitations">Félicitations</option>
        </select>
      </div>
      <div class="form-group mb-4">
        <label>Message (Éditeur complet)</label>
        ${createEditorHTML()}
      </div>
    `, [
      { text: 'Annuler', class: 'btn-outline', action: closeModal },
      { text: 'Enregistrer', class: 'btn-primary', action: async () => {
        const type = document.getElementById('carnet-type').value;
        const editor = new RichEditor(document.querySelector('.rte'));
        const html = editor.getHTML();
        
        if (!stripHTML(html).trim()) { showToast('Le message est vide.', 'error'); return; }
        
        await fsAdd('carnet_entries', {
          studentId: selectedStudent.id,
          authorId: state.currentProfile.id,
          authorName: `${state.currentProfile.prenom} ${state.currentProfile.nom}`,
          date: Date.now(),
          type,
          content: html,
          read: false,
          readAt: null
        });
        
        state.cached.carnet_entries = await fsGet('carnet_entries');
        logAction('CARNET_ADD', `Observation pour ${selectedStudent.id}`);
        closeModal();
        showToast('Observation ajoutée.', 'success');
        renderCarnet();
      }}
    ]);
  });
}

window.deleteCarnetEntry = async (id) => {
  if (!confirm('Supprimer cette observation ?')) return;
  await fsDel('carnet_entries', id);
  state.cached.carnet_entries = state.cached.carnet_entries.filter(c => c._id !== id);
  showToast('Observation supprimée.', 'success');
  renderCarnet();
};
// -----------------------------------------------------------

function renderSearch() {
  const content = document.getElementById('page-wrapper');
  const q = state.pageContext.query || '';
  const lq = q.toLowerCase();
  const accResults = state.cached.accounts.filter(a => a.active !== false && (`${a.prenom} ${a.nom}`.toLowerCase().includes(lq) || a.id.includes(lq)));
  const postResults = state.cached.posts.filter(p => p.title.toLowerCase().includes(lq) || (p.description||'').toLowerCase().includes(lq));
  const resResults = state.cached.resources.filter(r => r.title.toLowerCase().includes(lq));
  const msgResults = state.cached.messages.filter(m => (m.to === state.currentProfile.id || m.from === state.currentProfile.id) && (m.subject.toLowerCase().includes(lq) || stripHTML(m.body).toLowerCase().includes(lq)));
  const evtResults = state.cached.agenda.filter(e => e.title.toLowerCase().includes(lq));
  const carnetResults = state.cached.carnet_entries.filter(c => stripHTML(c.content).toLowerCase().includes(lq));

  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Résultats de recherche</h2><p>Pour : "${escapeHtml(q)}"</p></div></div>
      <div class="page-body">
        <div class="widget-grid">
          ${accResults.length ? `<div class="card"><div class="card-header"><h3>👥 Comptes (${accResults.length})</h3></div><div class="card-body p-0">${accResults.slice(0,5).map(a => `<div style="padding:12px 20px;border-bottom:1px solid var(--gris-clair);"><strong>${escapeHtml(a.prenom)} ${escapeHtml(a.nom)}</strong><br><span class="text-xs text-muted">${getRoleLabel(a.role)}</span></div>`).join('')}</div></div>` : ''}
          ${carnetResults.length ? `<div class="card"><div class="card-header"><h3>📖 Carnet (${carnetResults.length})</h3></div><div class="card-body p-0">${carnetResults.slice(0,5).map(c => `<div style="padding:12px 20px;border-bottom:1px solid var(--gris-clair);"><strong>Observation de ${escapeHtml(c.authorName)}</strong><br><span class="text-xs text-muted">${stripHTML(c.content).slice(0,50)}</span></div>`).join('')}</div></div>` : ''}
          ${postResults.length ? `<div class="card"><div class="card-header"><h3>📰 Actualités (${postResults.length})</h3></div><div class="card-body p-0">${postResults.slice(0,5).map(p => `<div style="padding:12px 20px;border-bottom:1px solid var(--gris-clair);"><strong>${escapeHtml(p.title)}</strong></div>`).join('')}</div></div>` : ''}
          ${resResults.length ? `<div class="card"><div class="card-header"><h3>📄 Ressources (${resResults.length})</h3></div><div class="card-body p-0">${resResults.slice(0,5).map(r => `<div style="padding:12px 20px;border-bottom:1px solid var(--gris-clair);"><strong>${escapeHtml(r.title)}</strong></div>`).join('')}</div></div>` : ''}
          ${msgResults.length ? `<div class="card"><div class="card-header"><h3>✉️ Messages (${msgResults.length})</h3></div><div class="card-body p-0">${msgResults.slice(0,5).map(m => `<div style="padding:12px 20px;border-bottom:1px solid var(--gris-clair);"><strong>${escapeHtml(m.subject)}</strong><br><span class="text-xs text-muted">${escapeHtml(m.fromName)}</span></div>`).join('')}</div></div>` : ''}
          ${evtResults.length ? `<div class="card"><div class="card-header"><h3>📅 Événements (${evtResults.length})</h3></div><div class="card-body p-0">${evtResults.slice(0,5).map(e => `<div style="padding:12px 20px;border-bottom:1px solid var(--gris-clair);"><strong>${escapeHtml(e.title)}</strong></div>`).join('')}</div></div>` : ''}
        </div>
        ${(accResults.length + carnetResults.length + postResults.length + resResults.length + msgResults.length + evtResults.length === 0) ? '<div class="card"><div class="card-body text-center text-muted">Aucun résultat trouvé.</div></div>' : ''}
      </div>
    </div>
  `;
}

function renderMenu() {
  const content = document.getElementById('page-wrapper');
  const menu = state.cached.menu || {};
  const canEdit = ['admin','direction'].includes(state.currentRole);
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Menu de la cantine</h2><p>Menu de la semaine</p></div>${canEdit ? `<button class="btn btn-primary" id="manage-menu-btn">${menu.image ? '🔄 Changer le menu' : '+ Publier le menu'}</button>` : ''}</div>
      <div class="page-body">
        <div class="card"><div class="card-body" style="text-align:center;padding:32px;">
            ${menu.image ? `<img src="${menu.image}" alt="Menu de la cantine" style="max-width:100%;border-radius:12px;box-shadow:var(--ombre-md);">` : `<div style="padding:60px 20px;"><div style="font-size:56px;margin-bottom:16px;">🍽️</div><p class="text-muted" style="font-size:15px;font-weight:500;">Aucun menu n'est disponible pour le moment.</p></div>`}
            ${menu.lastUpdate ? `<p class="text-xs text-muted mt-4" style="font-weight:500;">Dernière mise à jour : ${new Date(menu.lastUpdate).toLocaleString('fr-FR')}</p>` : ''}
        </div></div>
      </div>
    </div>
  `;
  document.getElementById('manage-menu-btn')?.addEventListener('click', openMenuUploader);
}

function openMenuUploader() {
  const menu = state.cached.menu || {};
  openModal('Menu de la cantine', `
    <div class="form-group mb-4"><label>Image du menu (JPG/PNG)</label><input type="file" id="menu-file" accept="image/*"><p class="form-hint">L'image sera automatiquement redimensionnée.</p></div>
    <div id="menu-preview" style="text-align:center;margin-top:16px;">${menu.image ? `<p class="text-xs text-muted mb-2">Menu actuel :</p><img src="${menu.image}" style="max-width:100%;max-height:200px;border-radius:8px;box-shadow:var(--ombre-sm);">` : ''}</div>
  `, [
    ...(menu.image ? [{ text: '🗑️ Supprimer', class: 'btn-danger', action: async () => {
      if (!confirm('Supprimer le menu actuel ?')) return;
      const data = { image: null, lastUpdate: Date.now() }; await fsSet('settings', 'menu', data); state.cached.menu = data;
      logAction('MENU_DELETE', ''); closeModal(); showToast('Menu supprimé', 'success'); renderMenu();
    }}] : []),
    { text: 'Annuler', class: 'btn-outline', action: closeModal },
    { text: '📤 Publier', class: 'btn-primary', action: async () => {
      const file = document.getElementById('menu-file').files[0];
      if (!file) { showToast('Sélectionnez une image.', 'error'); return; }
      try {
        showToast('Compression…', 'info'); const base64 = await compressImage(file, 1200, 0.85);
        const data = { image: base64, lastUpdate: Date.now() }; await fsSet('settings', 'menu', data); state.cached.menu = data;
        logAction('MENU_UPDATE', 'Menu cantine publié'); closeModal(); showToast('Menu publié !', 'success'); renderMenu();
      } catch (err) { showToast('Erreur : ' + err.message, 'error'); }
    }}
  ]);
  document.getElementById('menu-file').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { document.getElementById('menu-preview').innerHTML = `<p class="text-xs text-muted mb-2">Aperçu :</p><img src="${ev.target.result}" style="max-width:100%;max-height:200px;border-radius:8px;box-shadow:var(--ombre-sm);">`; };
    reader.readAsDataURL(file);
  });
}

function renderDashboard() {
  const content = document.getElementById('page-wrapper');
  const p = state.currentProfile;
  const inbox = state.cached.messages.filter(m => m.to === p.id && m.folder === 'inbox');
  const unread = inbox.filter(m => !m.read).length;
  const posts = state.cached.posts;
  const today = new Date().toISOString().slice(0,10);
  const upcoming = state.cached.agenda.filter(e => e.date >= today).slice(0,3);
  const visibleServices = state.cached.services.filter(s => !s.roles || s.roles.length === 0 || s.roles.includes(state.currentRole));
  
  // Carnet widget
  const myCarnet = state.cached.carnet_entries.filter(c => c.studentId === p.id);
  const unreadCarnet = myCarnet.filter(c => !c.read).length;

  const defaultWidgets = [
    { id: 'w1', title: '📰 Dernières actualités', body: posts.slice(0,3).map(b => `<div style="padding:16px 24px;border-bottom:1px solid var(--gris-clair);"><div class="font-bold" style="font-size:14px;color:var(--gris-fonce);">${escapeHtml(b.title)}</div><div class="text-xs text-muted mt-1" style="font-weight:500;">${escapeHtml(b.authorName||'')} • ${new Date(b.date||0).toLocaleDateString('fr-FR')}</div></div>`).join('') || '<div style="padding:24px;" class="text-sm text-muted">Aucune actualité.</div>' },
    { id: 'w2', title: '✉️ Messages', body: unread>0?`<p class="text-sm" style="font-weight:500;">Vous avez <strong>${unread}</strong> message(s) non lu(s).</p>`:'<p class="text-sm text-muted">Aucun message non lu.</p>' },
    { id: 'w3', title: '🍽️ Menu de la cantine', body: state.cached.menu.image ? `<img src="${state.cached.menu.image}" style="max-width:100%;border-radius:8px;cursor:pointer;" onclick="navigateTo('menu')">` : '<p class="text-sm text-muted">Menu non disponible.</p>' },
    { id: 'w4', title: '📅 Prochains événements', body: upcoming.length ? upcoming.map(e => `<div class="text-sm mb-3" style="font-weight:500;"><strong>${new Date(e.date).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</strong> — ${escapeHtml(e.title)}</div>`).join('') : '<p class="text-sm text-muted">Aucun événement.</p>' },
    { id: 'w5', title: '🔗 Accès Rapide', body: `
      <div style="padding:16px 24px;">
        <a href="http://desktop-f416j0f/pronote/pageetablissement.html" target="_blank" style="display:flex;align-items:center;gap:12px;background:var(--bleu-clair);padding:12px;border-radius:8px;text-decoration:none;color:var(--bleu-institution);font-weight:700;margin-bottom:12px;">
          <span style="font-size:24px;">🎓</span> Se connecter à Pronote
        </a>
        ${visibleServices.slice(0,3).map(s => `<div class="mb-3"><a href="${escapeAttr(s.url)}" target="_blank" rel="noopener" class="text-sm" style="color:var(--bleu-accent);text-decoration:none;font-weight:600;">${s.icon||'🔗'} ${escapeHtml(s.name)} ↗</a></div>`).join('')}
      </div>
    ` }
  ];
  
  // Ajout dynamique du widget Carnet pour les élèves/parents
  if (state.currentRole === 'eleve' || state.currentRole === 'parent') {
      defaultWidgets.push({ id: 'w6', title: '📖 Carnet de Correspondance', body: `
        <div style="padding:16px 24px;">
           ${unreadCarnet > 0 
             ? `<p class="text-sm" style="font-weight:500;color:var(--rouge);">Vous avez <strong>${unreadCarnet}</strong> nouvelle(s) observation(s) !</p><button class="btn btn-sm btn-primary mt-3" onclick="navigateTo('carnet')">Consulter</button>` 
             : `<p class="text-sm text-muted">Aucune nouvelle observation.</p>`}
        </div>
      ` });
  }

  let orderedWidgets = [...defaultWidgets];
  if (state.cached.widgetOrder && state.cached.widgetOrder.length > 0) {
    orderedWidgets = state.cached.widgetOrder.map(id => defaultWidgets.find(w => w.id === id)).filter(Boolean);
    defaultWidgets.forEach(w => { if (!orderedWidgets.find(x => x.id === w.id)) orderedWidgets.push(w); });
  }

  content.innerHTML = `
    <div class="page">
      <div class="page-header">
        <div><h2>Bonjour, ${escapeHtml(p.prenom||p.id)} 👋</h2><p>${new Date().toLocaleDateString('fr-FR',{weekday:'long',year:'numeric',month:'long',day:'numeric'})}</p></div>
        <span class="badge badge-bleu" style="padding:8px 16px;font-size:13px;">${getRoleLabel(state.currentRole)}${p.type==='externe'?' • externe':''}${p.fonction?' • '+escapeHtml(p.fonction):''}</span>
      </div>
      <div class="page-body">
        <div class="widget-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));">
          <div class="stat-card"><div class="stat-icon orange">✉️</div><div class="stat-content"><div class="stat-value">${unread}</div><div class="stat-label">Messages non lus</div></div></div>
          <div class="stat-card"><div class="stat-icon vert">📰</div><div class="stat-content"><div class="stat-value">${posts.length}</div><div class="stat-label">Actualités</div></div></div>
          <div class="stat-card"><div class="stat-icon bleu">📅</div><div class="stat-content"><div class="stat-value">${upcoming.length}</div><div class="stat-label">Événements</div></div></div>
        </div>
        <div class="widget-grid" id="dashboard-widgets">
          ${orderedWidgets.map(w => `
            <div class="card draggable-widget" draggable="true" data-widget-id="${w.id}">
              <div class="drag-handle">⋮⋮</div>
              <div class="card-header"><h3>${w.title}</h3></div>
              <div class="card-body p-0">${w.body}</div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
  content.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => navigateTo(b.dataset.nav)));
  setupDragAndDrop();
}

function setupDragAndDrop() {
  let draggedItem = null;
  const container = document.getElementById('dashboard-widgets');
  if (!container) return;
  container.addEventListener('dragstart', (e) => { if (e.target.classList.contains('draggable-widget')) { draggedItem = e.target; setTimeout(() => e.target.style.opacity = '0.5', 0); } });
  container.addEventListener('dragend', () => {
    if (draggedItem) { draggedItem.style.opacity = '1'; draggedItem = null; const order = [...container.querySelectorAll('.draggable-widget')].map(w => w.dataset.widgetId); state.cached.widgetOrder = order; localStorage.setItem('educ75_widgets', JSON.stringify(order)); }
  });
  container.addEventListener('dragover', (e) => {
    e.preventDefault(); if (!draggedItem) return;
    const afterElement = getDragAfterElement(container, e.clientY);
    if (afterElement == null) container.appendChild(draggedItem); else container.insertBefore(draggedItem, afterElement);
  });
  function getDragAfterElement(container, y) {
    const draggableElements = [...container.querySelectorAll('.draggable-widget:not([style*="opacity: 0.5"])')];
    return draggableElements.reduce((closest, child) => {
      const box = child.getBoundingClientRect(); const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) return { offset: offset, element: child }; else return closest;
    }, { offset: Number.NEGATIVE_INFINITY }).element;
  }
}

async function renderMessagerie() {
  const content = document.getElementById('page-wrapper');
  const msgSettings = await fsGetMsgSettings();
  if (!msgSettings.enabled && state.currentRole !== 'admin') {
    content.innerHTML = `<div class="page"><div class="page-body"><div class="maintenance-banner active"><strong>📭 Messagerie désactivée</strong></div></div></div>`;
    return;
  }
  const p = state.currentProfile;

  if (state.pageContext.openMessageId) {
    const msg = state.cached.messages.find(m => m._id === state.pageContext.openMessageId);
    if (msg) return renderMessageView(msg);
  }
  if (state.pageContext.openGroupId) {
    const group = state.cached.groups.find(g => g._id === state.pageContext.openGroupId);
    if (group) return renderGroupChatView(group);
  }
  if (state.pageContext.compose) return renderCompose();

  const isTrash = state.activeMsgTab === 'trash';
  
  let inbox = state.cached.messages.filter(m => m.to === p.id && m.folder === 'inbox' && !isTrash);
  let sent = state.cached.messages.filter(m => m.from === p.id && m.folder === 'sent' && !isTrash);
  let drafts = state.cached.messages.filter(m => m.from === p.id && m.folder === 'drafts' && !isTrash);
  let trash = state.cached.messages.filter(m => (m.from === p.id || m.to === p.id) && m.folder === 'trash');
  
  let currentList = [];
  if (state.activeMsgTab === 'inbox') currentList = inbox;
  else if (state.activeMsgTab === 'sent') currentList = sent;
  else if (state.activeMsgTab === 'drafts') currentList = drafts;
  else if (state.activeMsgTab === 'trash') currentList = trash;
  else if (state.activeMsgTab === 'favorites') currentList = state.cached.messages.filter(m => (m.from === p.id || m.to === p.id) && m.isFavorite && m.folder !== 'trash');
  else currentList = [];

  if (state.msgSearch) {
    const q = state.msgSearch.toLowerCase();
    currentList = currentList.filter(m => 
      m.subject.toLowerCase().includes(q) || 
      stripHTML(m.body).toLowerCase().includes(q) || 
      (m.fromName && m.fromName.toLowerCase().includes(q)) || 
      (m.toName && m.toName.toLowerCase().includes(q))
    );
  }
  
  currentList.sort((a,b)=>b.date-a.date);
  const unread = inbox.filter(m => !m.read).length;

  content.innerHTML = `
    <div class="page" style="padding:0;height:calc(100vh - 72px);height:calc(100dvh - 72px);">
      <div class="page-header" style="flex-shrink:0;padding-bottom:20px;">
        <div><h2>Messagerie</h2><p>${unread} non lu(s)</p></div>
        <div class="page-header-actions">
          <button class="btn btn-outline" id="toggle-view-btn" title="Changer de vue">
            ${state.msgViewMode === 'list' ? '📊 Vue Tableau' : '💬 Vue Liste'}
          </button>
          <button class="btn btn-outline" id="new-group-btn">👥 Nouveau groupe</button>
          <button class="btn btn-primary" id="new-msg-btn">✉️ Nouveau message</button>
        </div>
      </div>
      <div style="padding: 0 32px 16px; border-bottom: 1px solid var(--gris-bordure);">
        <div class="tabs" style="margin-bottom: 0; overflow-x:auto; white-space:nowrap;">
          <button class="tab ${state.activeMsgTab==='inbox'?'active':''}" data-tab="inbox">📥 Reçus</button>
          <button class="tab ${state.activeMsgTab==='sent'?'active':''}" data-tab="sent">📤 Envoyés</button>
          <button class="tab ${state.activeMsgTab==='drafts'?'active':''}" data-tab="drafts">📝 Brouillons</button>
          <button class="tab ${state.activeMsgTab==='favorites'?'active':''}" data-tab="favorites">⭐ Favoris</button>
          <button class="tab ${state.activeMsgTab==='trash'?'active':''}" data-tab="trash">🗑️ Corbeille</button>
          <button class="tab ${state.activeMsgTab==='groups'?'active':''}" data-tab="groups">👥 Groupes</button>
        </div>
      </div>

      <div class="msg-list" style="padding: 24px 32px; flex:1; overflow-y:auto;">
        
        <div class="msg-search-bar">
          <input type="text" id="msg-search-input" placeholder="🔍 Rechercher dans les messages…" value="${escapeAttr(state.msgSearch)}">
          ${state.activeMsgTab === 'trash' ? `<button class="btn btn-danger" id="empty-trash-btn">Vider la corbeille</button>` : ''}
        </div>

        ${state.activeMsgTab === 'groups' ? renderGroupsList() : renderMessageList(state.activeMsgTab, currentList)}
        
        ${currentList.length >= state.paginationLimit ? `<div class="text-center mt-4"><button class="btn btn-outline" id="load-more-btn">⬇️ Charger plus de messages</button></div>` : ''}
      </div>
    </div>
  `;

  content.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { 
    state.activeMsgTab = b.dataset.tab; 
    state.msgSearch = '';
    renderMessagerie(); 
  }));

  document.getElementById('toggle-view-btn').addEventListener('click', () => {
    state.msgViewMode = state.msgViewMode === 'list' ? 'table' : 'list';
    renderMessagerie();
  });
  
  document.getElementById('new-msg-btn').addEventListener('click', () => { state.pageContext.compose = true; renderMessagerie(); });
  document.getElementById('new-group-btn')?.addEventListener('click', openCreateGroupModal);
  
  document.getElementById('msg-search-input').addEventListener('input', (e) => {
    state.msgSearch = e.target.value;
    const listContainer = document.getElementById('msg-list-container');
    if (listContainer) {
       const q = state.msgSearch.toLowerCase();
       listContainer.querySelectorAll(state.msgViewMode === 'list' ? '.msg-item' : 'tbody tr').forEach(el => {
          el.style.display = el.textContent.toLowerCase().includes(q) ? '' : 'none';
       });
    }
  });

  document.getElementById('empty-trash-btn')?.addEventListener('click', async () => {
    if (!confirm('Vider définitivement la corbeille ? Cette action est irréversible.')) return;
    const toDel = state.cached.messages.filter(m => (m.from === p.id || m.to === p.id) && m.folder === 'trash');
    for (const m of toDel) await fsDel('messages', m._id);
    state.cached.messages = state.cached.messages.filter(m => m.folder !== 'trash');
    showToast('Corbeille vidée.', 'success');
    renderMessagerie();
  });

  document.getElementById('load-more-btn')?.addEventListener('click', async () => {
    state.paginationLimit += 20;
    const btn = document.getElementById('load-more-btn');
    btn.textContent = 'Chargement…'; btn.disabled = true;
    await loadAll();
    renderMessagerie();
  });

  // Événements sur les messages
  if (state.activeMsgTab !== 'groups') {
    content.querySelectorAll('[data-open-msg]').forEach(el => el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-check-msg]') || e.target.closest('[data-del-msg]') || e.target.closest('[data-star-msg]')) return;
      const id = el.dataset.openMsg; const m = state.cached.messages.find(x => x._id === id);
      if (m && m.to === p.id && !m.read) { await fsSet('messages', id, { read: true }); m.read = true; }
      state.pageContext.openMessageId = id; renderMessagerie();
    }));
    
    content.querySelectorAll('[data-del-msg]').forEach(b => b.addEventListener('click', async (e) => {
      e.stopPropagation(); 
      const id = b.dataset.delMsg;
      const m = state.cached.messages.find(x => x._id === id);
      if (m.folder === 'trash') {
        if (!confirm('Supprimer définitivement ce message ?')) return;
        await fsDel('messages', id);
        state.cached.messages = state.cached.messages.filter(x => x._id !== id);
        showToast('Message supprimé définitivement.', 'success');
      } else {
        await fsSet('messages', id, { folder: 'trash' });
        m.folder = 'trash';
        showToast('Message déplacé dans la corbeille.', 'success');
      }
      renderMessagerie(); 
    }));

    content.querySelectorAll('[data-star-msg]').forEach(b => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = b.dataset.starMsg;
      const m = state.cached.messages.find(x => x._id === id);
      const newVal = !m.isFavorite;
      await fsSet('messages', id, { isFavorite: newVal });
      m.isFavorite = newVal;
      renderMessagerie();
    }));
  } else {
    content.querySelectorAll('[data-open-group]').forEach(el => el.addEventListener('click', () => { state.pageContext.openGroupId = el.dataset.openGroup; renderMessagerie(); }));
  }
}

function renderGroupsList() {
  const groups = state.cached.groups;
  if (!groups.length) return `<div class="text-center text-muted" style="padding:40px;">Vous n'êtes membre d'aucun groupe.</div>`;
  return groups.map(g => `
    <div class="msg-item" data-open-group="${g._id}" style="cursor:pointer;">
      <div style="width:40px;height:40px;background:var(--bleu-clair);color:var(--bleu-accent);border-radius:10px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;">👥</div>
      <div class="msg-item-content"><div class="msg-from"><span>${escapeHtml(g.name)}</span></div><div class="msg-preview">${g.members.length} membre(s) ${g.linkedClass?`• Classe : ${escapeHtml(g.linkedClass)}`:''}</div></div>
    </div>
  `).join('');
}

function renderMessageList(folder, list) {
  if (!list.length) return `<div class="text-sm text-muted" style="padding:60px;text-align:center;font-weight:500;">Aucun message dans ce dossier.</div>`;
  
  if (state.msgViewMode === 'table') {
    return `
      <div class="table-responsive">
        <table class="msg-table-view">
          <thead><tr><th class="col-star">☆</th><th>Expéditeur / Destinataire</th><th>Objet</th><th class="col-date">Date</th><th class="col-check"></th></tr></thead>
          <tbody id="msg-list-container">
          ${list.map(m => {
            const isStarred = m.isFavorite ? 'msg-star' : 'msg-star off';
            const starIcon = m.isFavorite ? '★' : '☆';
            const readStatus = (folder==='sent') ? (m.read ? '✓✓ Lu' : '✓ Envoyé') : '';
            const readColor = m.read ? 'var(--bleu-accent)' : 'var(--gris-moyen)';
            return `<tr class="${!m.read && folder==='inbox'?'unread':''}" data-open-msg="${m._id}">
              <td class="col-star"><span class="${isStarred}" data-star-msg="${m._id}" style="cursor:pointer;font-size:18px;">${starIcon}</span></td>
              <td><strong>${escapeHtml(folder==='inbox'?m.fromName:(m.toName||m.to))}</strong> ${readStatus ? `<span style="font-size:11px;color:${readColor};margin-left:8px;">${readStatus}</span>`:''}</td>
              <td>${escapeHtml(m.subject)} ${m.attachments && m.attachments.length ? '📎' : ''}</td>
              <td class="col-date">${new Date(m.date).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</td>
              <td><button class="btn btn-xs btn-ghost" data-del-msg="${m._id}" onclick="event.stopPropagation()">${folder==='trash'?'❌':'🗑️'}</button></td>
            </tr>`;
          }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // Vue Liste classique
  return `
    <div id="msg-list-container">
      ${list.map(m => {
        const sender = state.cached.accounts.find(a => a.id === m.from);
        const senderRole = sender ? sender.role : '';
        const roleLabel = senderRole ? `<span class="badge badge-${roleBadgeColor(senderRole)}" style="font-size:9px;padding:2px 6px;margin-left:4px;">${getRoleLabel(senderRole)}</span>` : '';
        const isStarred = m.isFavorite ? 'msg-star' : 'msg-star off';
        const starIcon = m.isFavorite ? '★' : '☆';
        const readStatus = (folder==='sent') ? (m.read ? '<span style="color:var(--bleu-accent);font-size:12px;margin-left:8px;">✓✓ Lu</span>' : '<span style="color:var(--gris-moyen);font-size:12px;margin-left:8px;">✓ Envoyé</span>') : '';
        
        return `
        <div class="msg-item ${!m.read && folder==='inbox'?'unread':''}" data-open-msg="${m._id}">
          <div style="padding-top:4px;" onclick="event.stopPropagation()"><input type="checkbox" class="msg-checkbox" data-id="${m._id}" style="width:18px;height:18px;accent-color:var(--bleu-accent);cursor:pointer;"></div>
          <div class="msg-item-content">
            <div class="msg-from">
              <span style="display:flex;align-items:center;">
                ${escapeHtml(folder==='inbox'?m.fromName:(m.toName||m.to))} ${folder==='inbox' ? roleLabel : ''}
                ${readStatus}
              </span>
              <div style="display:flex;align-items:center;">
                <span class="msg-date">${new Date(m.date).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</span>
                <span class="${isStarred}" data-star-msg="${m._id}" style="cursor:pointer; margin-left:8px;">${starIcon}</span>
              </div>
            </div>
            <div class="msg-subject">${escapeHtml(m.subject)}</div>
            <div class="msg-preview">${stripHTML(m.body).slice(0,90)} ${m.attachments && m.attachments.length ? '📎' : ''}</div>
          </div>
          <button class="btn btn-xs btn-ghost" data-del-msg="${m._id}" onclick="event.stopPropagation()">${folder==='trash'?'❌':'🗑️'}</button>
        </div>
      `}).join('')}
    </div>
  `;
}

function renderMessageView(msg) {
  const content = document.getElementById('page-wrapper');
  
  const attachmentsHtml = (msg.attachments && msg.attachments.length) ? `
    <div class="msg-attachment-list">
      <p style="font-size:11px; font-weight:800; color:var(--gris-moyen); text-transform:uppercase;">Pièces jointes</p>
      ${msg.attachments.map(a => `<div class="msg-attachment-item"><a href="${a.data}" download="${escapeAttr(a.name)}">📎 ${escapeHtml(a.name)}</a></div>`).join('')}
    </div>
  ` : '';

  content.innerHTML = `
    <div class="page read-page">
      <div class="read-header">
        <button class="btn btn-sm btn-ghost" id="back-to-list" style="padding-left:0;">← Retour</button>
        <h2 style="margin-top:16px;font-size:24px;font-weight:800;">${escapeHtml(msg.subject)}</h2>
        <p class="text-sm text-muted mt-2" style="font-weight:500;">De : <strong>${escapeHtml(msg.fromName)}</strong> • ${new Date(msg.date).toLocaleString('fr-FR')}</p>
        <div class="read-toolbar">
          <button class="btn btn-primary" id="reply-btn">↩️ Répondre</button>
          <button class="btn btn-outline" id="reply-all-btn">↩️ Répondre à tous</button>
          <button class="btn btn-outline" id="forward-btn">➡️ Transférer</button>
          <button class="btn btn-outline" id="del-msg-view" style="color:var(--rouge);border-color:var(--rouge);">${msg.folder==='trash'?'❌ Supprimer définitivement':'🗑️ Corbeille'}</button>
        </div>
      </div>
      <div class="read-content">
        <div style="background:var(--blanc);border-radius:16px;padding:32px;box-shadow:var(--ombre-sm);border:1px solid var(--gris-clair);font-size:15px;line-height:1.7;">
          ${msg.body}
          ${attachmentsHtml}
        </div>
      </div>
    </div>
  `;

  document.getElementById('back-to-list').addEventListener('click', () => { state.pageContext.openMessageId = null; renderMessagerie(); });
  
  document.getElementById('reply-btn').addEventListener('click', () => { 
    state.pageContext = { compose:true, replyTo: msg.from, replyToName: msg.fromName, replySubject: 'Re: ' + msg.subject }; 
    renderMessagerie(); 
  });

  document.getElementById('reply-all-btn').addEventListener('click', () => {
    const dests = [];
    const accFrom = state.cached.accounts.find(a => a.id === msg.from);
    if (accFrom) dests.push({ id: accFrom.id, name: `${accFrom.prenom} ${accFrom.nom}`.trim() });
    
    if (msg.to) {
      const ids = msg.to.split(',');
      ids.forEach(id => {
        const cleanId = id.trim();
        if (cleanId !== state.currentProfile.id && cleanId !== msg.from) {
          const acc = state.cached.accounts.find(a => a.id === cleanId);
          if (acc) dests.push({ id: acc.id, name: `${acc.prenom} ${acc.nom}`.trim() });
        }
      });
    }

    state.pageContext = { 
      compose: true, 
      replySubject: 'Re: ' + msg.subject, 
      replyBody: `<br><br><blockquote style="border-left:2px solid #ccc;padding-left:10px;color:#666;">De : ${msg.fromName}<br>${msg.body}</blockquote>`,
      presetDests: dests
    };
    renderMessagerie();
  });

  document.getElementById('forward-btn').addEventListener('click', () => {
    state.pageContext = { 
      compose: true, 
      replySubject: 'Tr: ' + msg.subject, 
      replyBody: `<br><br><blockquote style="border-left:2px solid #ccc;padding-left:10px;color:#666;">De : ${msg.fromName}<br>${msg.body}</blockquote>`,
      forwardAttachments: msg.attachments || []
    };
    renderMessagerie();
  });

  document.getElementById('del-msg-view').addEventListener('click', async () => {
    if (msg.folder === 'trash') {
      if (!confirm('Supprimer définitivement ?')) return;
      await fsDel('messages', msg._id);
      state.cached.messages = state.cached.messages.filter(m => m._id !== msg._id);
      showToast('Supprimé définitivement.', 'success'); 
    } else {
      await fsSet('messages', msg._id, { folder: 'trash' });
      msg.folder = 'trash';
      showToast('Déplacé dans la corbeille.', 'success');
    }
    state.pageContext.openMessageId = null; renderMessagerie(); updateSidebar();
  });
}

function renderGroupChatView(group) {
  const content = document.getElementById('page-wrapper');
  const msgs = state.cached.groupMessages.filter(m => m.groupId === group._id).sort((a,b)=>a.date-b.date);
  content.innerHTML = `
    <div class="page chat-container">
      <div class="chat-header">
        <button class="btn btn-sm btn-ghost" id="back-to-list" style="padding-left:0;">← Retour</button>
        <h2 style="font-size:20px;font-weight:800;margin-left:12px;">👥 ${escapeHtml(group.name)}</h2>
        <span class="badge badge-gris" style="margin-left:auto;">${group.members.length} membres</span>
      </div>
      <div class="chat-messages" id="chat-messages">
        ${msgs.length ? msgs.map(m => {
          const isMine = m.from === state.currentProfile.id;
          return `<div class="chat-bubble ${isMine ? 'mine' : 'other'}">${!isMine ? `<div class="chat-author">${escapeHtml(m.fromName)}</div>` : ''}${m.body}<div style="font-size:10px;opacity:0.7;text-align:right;margin-top:6px;">${new Date(m.date).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}</div></div>`;
        }).join('') : '<div class="text-center text-muted">Aucun message dans ce groupe. Soyez le premier à écrire !</div>'}
      </div>
      <div class="chat-input-area">
        <input type="text" id="chat-input" placeholder="Écrivez un message…" autocomplete="off">
        <button class="btn btn-primary" id="chat-send-btn" style="border-radius:20px;">Envoyer</button>
      </div>
    </div>
  `;
  const chatBox = document.getElementById('chat-messages'); if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
  document.getElementById('back-to-list').addEventListener('click', () => { state.pageContext.openGroupId = null; renderMessagerie(); });
  const sendMsg = async () => {
    const txt = document.getElementById('chat-input').value.trim(); if (!txt) return;
    document.getElementById('chat-input').value = '';
    await fsAdd('groupMessages', { groupId: group._id, from: state.currentProfile.id, fromName: `${state.currentProfile.prenom} ${state.currentProfile.nom}`, body: escapeHtml(txt), date: Date.now() });
    renderGroupChatView(group);
  };
  document.getElementById('chat-send-btn').addEventListener('click', sendMsg);
  document.getElementById('chat-input').addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMsg(); });
}

function openCreateGroupModal() {
  openModal('Créer un groupe', `
    <div class="form-group mb-4"><label>Nom du groupe *</label><input type="text" id="grp-name" placeholder="Ex: 6ème A"></div>
    
    <div class="flex gap-2 mb-3">
      <input type="text" id="grp-search" placeholder="Rechercher un élève, un prof…" style="flex:1; padding:10px 14px; border:1.5px solid var(--gris-bordure); border-radius:8px; outline:none; background:var(--blanc); color:var(--gris-fonce); font-size:13px;">
      <select id="grp-filter-role" style="padding:10px 14px; border:1.5px solid var(--gris-bordure); border-radius:8px; font-size:13px; background:var(--blanc); color:var(--gris-fonce); font-weight:600;">
        <option value="">Tous les rôles</option>
        <option value="eleve">Élèves</option>
        <option value="professeur">Profs</option>
        <option value="parent">Parents</option>
        <option value="cpe">CPE</option>
      </select>
    </div>

    <div class="flex justify-between items-center mb-2" style="padding: 0 8px;">
      <span class="text-xs text-muted" style="font-weight:700;">SÉLECTION</span>
      <button class="btn btn-xs btn-outline" id="grp-select-all" style="font-size:11px;">Tout sélectionner (filtré)</button>
    </div>

    <div class="module-check-grid" id="grp-user-list" style="max-height: 250px; overflow-y:auto; border:1px solid var(--gris-bordure); border-radius:10px; padding:10px;">
      <!-- Rempli par JS -->
    </div>
  `, [
    { text: 'Annuler', class: 'btn-outline', action: closeModal },
    { text: 'Créer le groupe', class: 'btn-primary', action: async () => {
      const name = document.getElementById('grp-name').value.trim();
      const selected = [...document.querySelectorAll('.grp-user-cb:checked')].map(cb => cb.value);
      
      if (!name) { showToast('Le nom du groupe est requis.', 'error'); return; }
      if (!selected.length) { showToast('Sélectionnez au moins une personne.', 'error'); return; }

      await fsAdd('destGroups', { name, members: selected });
      state.cached.destGroups = await fsGet('destGroups');
      
      logAction('GROUP_CREATE', name);
      closeModal();
      showToast('Groupe créé avec succès.', 'success');
      renderMessagerie();
    }}
  ], true);

  const accounts = state.cached.accounts.filter(a => a.active !== false && a.id !== state.currentProfile.id);
  
  function renderUserList() {
    const q = document.getElementById('grp-search').value.toLowerCase();
    const filterRole = document.getElementById('grp-filter-role').value;
    const listContainer = document.getElementById('grp-user-list');
    
    const filtered = accounts.filter(a => {
      if (filterRole && a.role !== filterRole) return false;
      if (q) {
        const txt = `${a.prenom} ${a.nom} ${a.id} ${a.classe || ''} ${a.matiere || ''} ${getRoleLabel(a.role)}`.toLowerCase();
        if (!txt.includes(q)) return false;
      }
      return true;
    }).sort((a,b) => (a.nom||'').localeCompare(b.nom||''));

    if (!filtered.length) {
      listContainer.innerHTML = '<div class="text-xs text-muted text-center p-4">Aucun résultat pour cette recherche.</div>';
      return;
    }

    listContainer.innerHTML = filtered.map(a => {
      const subtext = a.role === 'professeur' ? (a.matiere || '') : (a.classe || '');
      return `<label class="module-check" style="margin:0; padding:10px; border:none; border-bottom:1px solid var(--gris-clair);">
        <input type="checkbox" class="grp-user-cb" value="${escapeAttr(a.id)}">
        <div style="display:flex;flex-direction:column;flex:1;">
          <span style="font-weight:700;">${escapeHtml(a.prenom||'')} ${escapeHtml(a.nom||'')}</span>
          <span style="font-size:11px;color:var(--gris-moyen);">${escapeHtml(subtext)} • ${getRoleLabel(a.role)}</span>
        </div>
      </label>`;
    }).join('');
  }

  renderUserList();

  document.getElementById('grp-search').addEventListener('input', renderUserList);
  document.getElementById('grp-filter-role').addEventListener('change', renderUserList);
  
  document.getElementById('grp-select-all').addEventListener('click', () => {
    const cbs = document.querySelectorAll('.grp-user-cb');
    const allChecked = [...cbs].every(cb => cb.checked);
    cbs.forEach(cb => cb.checked = !allChecked);
    document.getElementById('grp-select-all').textContent = allChecked ? 'Tout sélectionner (filtré)' : 'Tout désélectionner';
  });
}

async function renderCompose() {
  const content = document.getElementById('page-wrapper');
  const ctx = state.pageContext;
  const msgSettings = await fsGetMsgSettings();
  
  let currentAttachments = ctx.forwardAttachments || [];
  let currentSignature = state.currentProfile.signature || '';

  content.innerHTML = `
    <div class="page">
      <div class="read-header">
        <button class="btn btn-sm btn-ghost" id="back-to-list" style="padding-left:0;">← Retour</button>
        <h2 style="margin-top:16px;font-size:24px;font-weight:800;">Nouveau message</h2>
      </div>
      <div class="read-content" style="background:var(--gris-clair);">
        <div class="card" style="max-width:900px;margin:0 auto;border:none;box-shadow:var(--ombre-lg);">
          <div class="card-body" style="padding:32px;">
            
            <div class="form-group mb-4">
              <label>Destinataires <span style="color:var(--rouge);">*</span></label>
              <div class="flex gap-2 mb-3 flex-wrap" id="dest-chips"></div>
              <div class="flex gap-2">
                <input type="text" id="dest-search" placeholder="Rechercher un nom, une classe, un groupe…" autocomplete="off" style="background:var(--gris-clair);">
                <button class="btn btn-outline" id="toggle-picker-btn" type="button" style="padding:0 16px; font-size:20px;">+</button>
              </div>
              
              <div class="dest-picker mt-3" id="dest-picker" style="display:none;">
                <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 16px; background:var(--gris-clair); border-bottom:1px solid var(--gris-bordure); position:sticky; top:0; z-index:2;">
                  <span style="font-size:11px; font-weight:800; text-transform:uppercase; color:var(--gris-moyen);">Sélectionnez des destinataires</span>
                  <button class="btn btn-xs btn-ghost" id="close-picker-btn" type="button" style="font-size:16px; padding:4px 8px;">✕</button>
                </div>
                <div id="dest-picker-list"></div>
              </div>
            </div>

            <div class="form-group mb-4" id="bcc-container" style="display:none;">
              <label>Copie Cachée (Cci) <span style="font-size:11px;font-weight:400;color:var(--gris-moyen);">(Invisible pour les autres)</span></label>
              <div class="flex gap-2 mb-3 flex-wrap" id="bcc-chips"></div>
              <input type="text" id="bcc-search" placeholder="Ajouter un destinataire caché…" style="background:var(--gris-clair);">
            </div>
            <div class="mb-4"><a href="#" id="show-bcc-btn" style="font-size:12px;color:var(--bleu-accent);text-decoration:none;font-weight:600;">+ Ajouter une copie cachée (Cci)</a></div>

            <div class="form-group mb-4"><label>Objet <span style="color:var(--rouge);">*</span></label><input type="text" id="msg-subject" value="${escapeAttr(ctx.replySubject||'')}" placeholder="Sujet" oninput="triggerAutoSave()"></div>
            <div class="form-group mb-5"><label>Message <span style="color:var(--rouge);">*</span></label>${createEditorHTML()}</div>
            
            <div class="mb-4">
              <label style="font-size:13px; font-weight:600; display:block; margin-bottom:8px;">Pièces jointes</label>
              <input type="file" id="msg-attach-input" style="display:none;" multiple>
              <button class="btn btn-outline btn-sm" id="msg-attach-btn" type="button">📎 Ajouter un fichier</button>
              <div id="attach-preview-container" class="flex flex-col gap-2 mt-3"></div>
            </div>

            <div class="flex gap-3 flex-wrap">
              <button class="btn btn-primary" id="send-btn" style="padding:12px 24px;font-size:15px;">📤 Envoyer</button>
              <button class="btn btn-outline" id="draft-btn" style="padding:12px 24px;">💾 Brouillon</button>
              <button class="btn btn-ghost" id="cancel-btn" style="margin-left:auto;">Annuler</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
  const editor = new RichEditor(document.querySelector('.rte'));
  if (ctx.replyBody) {
    editor.setHTML(ctx.replyBody);
  } else if (currentSignature) {
    editor.setHTML(`<br><br><div style="color:#666;border-top:1px solid #eee;padding-top:10px;font-size:13px;">${currentSignature.replace(/\n/g, '<br>')}</div>`);
  }
  
  window.triggerAutoSave = () => {
    localStorage.setItem('educ75_draft_subject', document.getElementById('msg-subject').value);
    localStorage.setItem('educ75_draft_body', editor.getHTML());
  };

  const savedSubj = localStorage.getItem('educ75_draft_subject');
  const savedBody = localStorage.getItem('educ75_draft_body');
  if (savedSubj && !ctx.replySubject) document.getElementById('msg-subject').value = savedSubj;
  if (savedBody && !ctx.replyBody) editor.setHTML(savedBody);

  let autoSaveInterval = setInterval(() => {
    if (window.triggerAutoSave) window.triggerAutoSave();
  }, 3000);

  window.clearDraft = () => {
    clearInterval(autoSaveInterval);
    localStorage.removeItem('educ75_draft_subject');
    localStorage.removeItem('educ75_draft_body');
  };

  let selectedDests = [];
  let selectedBcc = [];
  
  if (ctx.presetDests) selectedDests = ctx.presetDests.map(d => ({ ...d, isGroup: false }));
  else if (ctx.replyTo) { 
    const acc = state.cached.accounts.find(a => a.id === ctx.replyTo); 
    const name = ctx.replyToName || (acc ? `${acc.prenom} ${acc.nom}` : ctx.replyTo); 
    selectedDests = [{ id: ctx.replyTo, name, isGroup: false }]; 
  }

  function renderAttachments() {
    const el = document.getElementById('attach-preview-container');
    el.innerHTML = currentAttachments.map((a, i) => `
      <div class="msg-attachment-box">
        <span>📎 ${escapeHtml(a.name)}</span>
        <button class="btn btn-xs btn-ghost" style="color:var(--rouge);" onclick="removeAttachment(${i})">✕</button>
      </div>
    `).join('');
  }
  renderAttachments();

  window.removeAttachment = (i) => { currentAttachments.splice(i, 1); renderAttachments(); };

  document.getElementById('msg-attach-btn').addEventListener('click', () => document.getElementById('msg-attach-input').click());
  document.getElementById('msg-attach-input').addEventListener('change', async (e) => {
    const files = e.target.files;
    if (!files.length) return;
    
    for (let f of files) {
      if (f.size > 800000) { showToast(`Le fichier "${f.name}" est trop gros (max 800 Ko).`, 'warning'); continue; }
      
      const reader = new FileReader();
      reader.onload = (ev) => {
        currentAttachments.push({ name: f.name, data: ev.target.result, type: f.type });
        renderAttachments();
      };
      reader.readAsDataURL(f);
    }
    e.target.value = '';
  });

  document.getElementById('show-bcc-btn').addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('bcc-container').style.display = 'block';
    document.getElementById('show-bcc-btn').style.display = 'none';
  });

  renderChips(); 
  renderDestPicker('');

  document.getElementById('toggle-picker-btn').addEventListener('click', () => {
    const p = document.getElementById('dest-picker');
    p.style.display = p.style.display === 'none' ? 'block' : 'none';
    if (p.style.display === 'block') {
      renderDestPicker(document.getElementById('dest-search').value);
      document.getElementById('dest-search').focus();
    }
  });

  document.getElementById('close-picker-btn').addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('dest-picker').style.display = 'none';
  });

  document.getElementById('dest-search').addEventListener('input', (e) => { 
    document.getElementById('dest-picker').style.display='block'; 
    renderDestPicker(e.target.value); 
  });

  function renderChips() {
    const el = document.getElementById('dest-chips');
    el.innerHTML = selectedDests.map(d => `
      <span class="chip" style="${d.isGroup || d.isClass ? 'background:var(--violet-clair);color:var(--violet);' : ''}">
        ${escapeHtml(d.name)} <button class="remove" data-remove-chip="${escapeAttr(d.id)}" type="button">×</button>
      </span>
    `).join('');
    el.querySelectorAll('[data-remove-chip]').forEach(b => b.addEventListener('click', () => { 
      selectedDests = selectedDests.filter(x => x.id !== b.dataset.removeChip); 
      renderChips(); 
      renderDestPicker(document.getElementById('dest-search').value);
    }));

    const elBcc = document.getElementById('bcc-chips');
    elBcc.innerHTML = selectedBcc.map(d => `
      <span class="chip" style="background:var(--gris-clair);color:var(--gris-fonce);">
        ${escapeHtml(d.name)} <button class="remove" data-remove-bcc="${escapeAttr(d.id)}" type="button">×</button>
      </span>
    `).join('');
    elBcc.querySelectorAll('[data-remove-bcc]').forEach(b => b.addEventListener('click', () => { 
      selectedBcc = selectedBcc.filter(x => x.id !== b.dataset.removeBcc); 
      renderChips(); 
    }));
  }
  
  function renderDestPicker(filter) {
    const accounts = state.cached.accounts;
    const groups = state.cached.destGroups;
    const q = filter.toLowerCase();
    const picker = document.getElementById('dest-picker-list');
    const grouped = {};
    
    // 1. Classes
    const classes = [...new Set(accounts.filter(a => a.role === 'eleve' && a.classe).map(a => a.classe))].sort();
    let classHtml = '';
    if (classes.length) {
      const filteredClasses = classes.filter(c => c.toLowerCase().includes(q));
      if (filteredClasses.length) {
        classHtml += `<details class="dest-details" open><summary class="dest-group-label">🏫 Classes <span class="badge badge-gris" style="font-size:10px;">${filteredClasses.length}</span></summary>`;
        classHtml += filteredClasses.map(c => {
          const isSelected = selectedDests.find(d => d.id === `class_${c}`);
          const studentsCount = accounts.filter(a => a.role === 'eleve' && a.classe === c).length;
          return `<div class="dest-item" data-pick-class="${escapeAttr(c)}" style="background:${isSelected?'var(--bleu-clair)':'transparent'};">
            <input type="checkbox" ${isSelected ? 'checked' : ''} style="pointer-events:none;">
            <div style="display:flex;flex-direction:column;flex:1;">
              <span style="font-weight:700; color:var(--bleu-institution);">🏫 ${escapeHtml(c)}</span>
              <span style="font-size:11px; color:var(--gris-moyen);">Toute la classe (${studentsCount} élèves)</span>
            </div>
          </div>`;
        }).join('');
        classHtml += `</details>`;
      }
    }

    // 2. Groupes
    let groupHtml = '';
    if (groups.length) {
      const filteredGroups = groups.filter(g => g.name.toLowerCase().includes(q));
      if (filteredGroups.length) {
        groupHtml += `<details class="dest-details" open><summary class="dest-group-label">👥 Groupes <span class="badge badge-gris" style="font-size:10px;">${filteredGroups.length}</span></summary>`;
        groupHtml += filteredGroups.map(g => {
          const isSelected = selectedDests.find(d => d.id === g._id && d.isGroup);
          return `<div class="dest-item" data-pick-group="${escapeAttr(g._id)}" style="background:${isSelected?'var(--violet-clair)':'transparent'};">
            <input type="checkbox" ${isSelected ? 'checked' : ''} style="pointer-events:none;">
            <div style="display:flex;flex-direction:column;flex:1;">
              <span style="font-weight:700; color:var(--violet);">👥 ${escapeHtml(g.name)}</span>
              <span style="font-size:11px; color:var(--gris-moyen);">${g.members.length} destinataires</span>
            </div>
          </div>`;
        }).join('');
        groupHtml += `</details>`;
      }
    }

    // 3. Utilisateurs
    accounts.forEach(a => {
      if (a.id === state.currentProfile.id || a.active === false) return;
      if (state.currentRole === 'eleve' && !msgSettings.allowStudentToStudent && ['eleve','parent'].includes(a.role)) return;
      if (q && !(`${a.prenom} ${a.nom}`.toLowerCase().includes(q) || a.id.includes(q) || getRoleLabel(a.role).toLowerCase().includes(q))) return;
      
      const g = a.role === 'eleve' && a.classe ? `Classe ${a.classe}` : (a.fonction ? a.fonction : getRoleLabel(a.role));
      if (!grouped[g]) grouped[g] = [];
      grouped[g].push(a);
    });

    const keys = Object.keys(grouped).sort((a,b) => {
      const aIsRole = Object.values(ROLE_RANK).some(r => getRoleLabel(r) === a);
      const bIsRole = Object.values(ROLE_RANK).some(r => getRoleLabel(r) === b);
      if (!aIsRole && bIsRole) return -1; if (aIsRole && !bIsRole) return 1; return a.localeCompare(b);
    });

    let usersHtml = '';
    keys.forEach(g => {
      const users = grouped[g].sort((a,b) => ((a.nom||'')+(a.prenom||'')).localeCompare((b.nom||'')+(b.prenom||'')));
      usersHtml += `<details class="dest-details"><summary class="dest-group-label">${escapeHtml(g)} <span class="badge badge-gris" style="font-size:10px;">${users.length}</span></summary>`;
      usersHtml += users.map(a => {
        const isSelected = selectedDests.find(d => d.id === a.id && !d.isGroup);
        let subtext = a.role === 'professeur' ? [a.matiere, a.classe].filter(Boolean).join(' - ') : (a.classe || a.matiere || '');
        return `<div class="dest-item" data-pick="${escapeAttr(a.id)}" style="background:${isSelected?'var(--bleu-clair)':'transparent'};">
          <input type="checkbox" ${isSelected ? 'checked' : ''} style="pointer-events:none;">
          <div style="display:flex;flex-direction:column;flex:1;">
            <span style="font-weight:700;">${escapeHtml(a.prenom||'')} ${escapeHtml(a.nom||'')} <span class="badge badge-${roleBadgeColor(a.role)}" style="font-size:9px;padding:2px 6px;margin-left:4px;">${getRoleLabel(a.role)}</span></span>
            ${subtext?`<span style="font-size:12px;color:var(--gris-moyen);margin-top:2px;font-weight:500;">${escapeHtml(subtext)}</span>`:''}
          </div>
        </div>`;
      }).join('');
      usersHtml += `</details>`;
    });

    let finalHtml = classHtml + groupHtml + usersHtml;
    if (!finalHtml) finalHtml = '<div style="padding:24px;text-align:center;color:var(--gris-moyen);font-size:14px;">Aucun destinataire trouvé.</div>';
    picker.innerHTML = finalHtml;

    picker.querySelectorAll('[data-pick-class]').forEach(el => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const className = el.dataset.pickClass;
      if (!selectedDests.find(d => d.id === `class_${className}`)) {
        const students = accounts.filter(a => a.role === 'eleve' && a.classe === className).map(a => a.id);
        selectedDests.push({ id: `class_${className}`, name: `🏫 Classe ${className}`, isClass: true, members: students });
      }
      renderChips(); renderDestPicker(document.getElementById('dest-search').value);
    }));

    picker.querySelectorAll('[data-pick-group]').forEach(el => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = groups.find(x => x._id === el.dataset.pickGroup); if (!g) return;
      if (!selectedDests.find(d => d.id === g._id && d.isGroup)) {
        selectedDests.push({ id: g._id, name: `👥 ${g.name}`, isGroup: true });
      }
      renderChips(); renderDestPicker(document.getElementById('dest-search').value);
    }));

    picker.querySelectorAll('[data-pick]').forEach(el => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = accounts.find(x => x.id === el.dataset.pick); if (!a) return;
      if (!selectedDests.find(d => d.id === a.id && !d.isGroup)) {
        selectedDests.push({ id: a.id, name: `${a.prenom||''} ${a.nom||''}`.trim(), isGroup: false });
      }
      renderChips(); renderDestPicker(document.getElementById('dest-search').value);
    }));
  }

  document.getElementById('back-to-list').addEventListener('click', () => { window.clearDraft(); state.pageContext = {}; renderMessagerie(); });
  document.getElementById('cancel-btn').addEventListener('click', () => { window.clearDraft(); state.pageContext = {}; renderMessagerie(); });
  
  document.getElementById('send-btn').addEventListener('click', async () => {
    const btn = document.getElementById('send-btn'); const originalText = btn.innerHTML;
    const subject = document.getElementById('msg-subject').value.trim(); const body = editor.getHTML();
    
    if (!selectedDests.length) { showToast('Ajoutez au moins un destinataire.', 'error'); return; }
    if (!subject) { showToast('L\'objet est obligatoire.', 'error'); return; }
    if (!stripHTML(body).trim() && currentAttachments.length === 0) { showToast('Le message est vide.', 'error'); return; }
    
    btn.innerHTML = '⏳ Envoi en cours…'; btn.disabled = true;
    const now = Date.now();

    try {
      const finalRecipients = new Set();
      const displayNames = [];

      for (const d of selectedDests) {
        if (d.isClass) {
          d.members.forEach(mId => finalRecipients.add(mId));
        } else if (d.isGroup) {
          const g = state.cached.destGroups.find(x => x._id === d.id);
          if (g && g.members) g.members.forEach(mId => finalRecipients.add(mId));
        } else {
          finalRecipients.add(d.id);
        }
        displayNames.push(d.name);
      }

      const recipientArray = [...finalRecipients];
      const batch = F().writeBatch(DB());

      for (const toId of recipientArray) {
        const acc = state.cached.accounts.find(a => a.id === toId);
        const toName = acc ? `${acc.prenom} ${acc.nom}` : toId;
        const newRef = F().doc(F().collection(DB(), 'messages'));
        batch.set(newRef, { from: state.currentProfile.id, fromName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), to: toId, toName: toName, subject, body, date: now, read: false, folder: 'inbox', attachments: currentAttachments, isFavorite: false });
      }

      for (const bcc of selectedBcc) {
          const acc = state.cached.accounts.find(a => a.id === bcc.id);
          const toName = acc ? `${acc.prenom} ${acc.nom}` : bcc.id;
          const newRef = F().doc(F().collection(DB(), 'messages'));
          batch.set(newRef, { from: state.currentProfile.id, fromName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), to: bcc.id, toName: toName, subject, body, date: now, read: false, folder: 'inbox', attachments: currentAttachments, isFavorite: false });
      }

      const sentRef = F().doc(F().collection(DB(), 'messages'));
      batch.set(sentRef, { from: state.currentProfile.id, fromName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), to: recipientArray.join(','), toName: displayNames.join(', '), subject, body, date: now, read: true, folder: 'sent', attachments: currentAttachments, isFavorite: false });

      await batch.commit();
      await logAction('MSG_SEND', subject); 
      window.clearDraft();
      state.pageContext = {}; 
      showToast(`Message envoyé à ${recipientArray.length} destinataire(s).`, 'success'); 
      renderMessagerie();

    } catch(e) { 
      console.error(e);
      showToast('Erreur lors de l\'envoi.', 'error'); 
      btn.innerHTML = originalText; btn.disabled = false; 
    }
  });

  document.getElementById('draft-btn').addEventListener('click', async () => {
    const subject = document.getElementById('msg-subject').value.trim() || '(sans objet)'; const body = editor.getHTML();
    await fsAdd('messages', { from: state.currentProfile.id, fromName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), to: selectedDests.map(d=>d.id).join(','), toName: selectedDests.map(d=>d.name).join(', '), subject, body, date: Date.now(), read:true, folder:'drafts', attachments: currentAttachments, isFavorite: false });
    state.cached.messages = await fsGet('messages'); 
    window.clearDraft();
    state.pageContext = {}; showToast('Brouillon enregistré', 'success'); renderMessagerie();
  });
}

function renderBlog() {
  const content = document.getElementById('page-wrapper');
  const posts = state.cached.posts;
  if (state.pageContext.openPostId) { const post = posts.find(p => p._id === state.pageContext.openPostId); if (post) return renderPostView(post); }
  const canCreate = ['direction','admin','professeur'].includes(state.currentRole);
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Actualités</h2><p>${posts.length} publication(s)</p></div>${canCreate?'<button class="btn btn-primary" id="new-post-btn">+ Nouvelle actualité</button>':''}</div>
      <div class="page-body">
        ${posts.map(p => `<div class="card mb-4" data-open-post="${p._id}" style="cursor:pointer;"><div class="card-body" style="padding:24px;"><div class="flex justify-between items-start gap-4 flex-wrap"><div style="flex:1;min-width:200px;"><h3 style="font-size:18px;font-weight:800;margin-bottom:8px;">${escapeHtml(p.title)}</h3><div class="text-xs text-muted" style="font-weight:600;">${escapeHtml(p.authorName||'')} • ${new Date(p.date||0).toLocaleDateString('fr-FR')} • <span class="badge badge-bleu" style="margin-left:6px;">${escapeHtml(p.tag||'Info')}</span></div>${p.description?`<p class="text-sm text-muted mt-3" style="font-size:14px;line-height:1.6;">${escapeHtml(p.description)}</p>`:''}</div>${canCreate && (p.author === state.currentProfile.id || hasRank('direction')) ? `<button class="btn btn-sm btn-ghost" data-del-post="${p._id}">🗑️</button>` : ''}</div></div></div>`).join('') || '<div class="card"><div class="card-body"><p class="text-sm text-muted">Aucune publication.</p></div></div>'}
      </div>
    </div>
  `;
  document.getElementById('new-post-btn')?.addEventListener('click', () => {
    openModal('Nouvelle actualité', `
      <div class="form-group mb-4"><label>Titre *</label><input type="text" id="np-title"></div>
      <div class="form-group mb-4"><label>Description</label><textarea id="np-desc" rows="3"></textarea></div>
      <div class="form-group"><label>Catégorie</label><select id="np-tag"><option>Info</option><option>Direction</option><option>Sortie</option><option>Événement</option></select></div>
    `, [
      { text:'Annuler', class:'btn-outline', action: closeModal },
      { text:'Créer', class:'btn-primary', action: async () => {
        const title = document.getElementById('np-title').value.trim(); if (!title) { showToast('Titre obligatoire.', 'error'); return; }
        const id = await fsAdd('posts', { title, description: document.getElementById('np-desc').value.trim(), author: state.currentProfile.id, authorName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), date: Date.now(), tag: document.getElementById('np-tag').value, visibility:'all', commentsEnabled:true, billets:[], comments:[] });
        await logAction('POST_CREATE', title); closeModal(); state.pageContext.openPostId = id; renderBlog();
      }}
    ]);
  });
  content.querySelectorAll('[data-open-post]').forEach(el => el.addEventListener('click', (e) => { if (e.target.closest('[data-del-post]')) return; state.pageContext.openPostId = el.dataset.openPost; renderBlog(); }));
  content.querySelectorAll('[data-del-post]').forEach(b => b.addEventListener('click', async (e) => {
    e.stopPropagation(); if (!confirm('Supprimer cette actualité ?')) return;
    await fsDel('posts', b.dataset.delPost); state.cached.posts = state.cached.posts.filter(p => p._id !== b.dataset.delPost); showToast('Supprimée', 'success'); renderBlog();
  }));
}

function renderPostView(post) {
  const content = document.getElementById('page-wrapper');
  const canManage = post.author === state.currentProfile.id || hasRank('direction');
  content.innerHTML = `
    <div class="page">
      <div class="read-header">
        <button class="btn btn-sm btn-ghost" id="back-posts" style="padding-left:0;">← Retour</button>
        <div class="flex justify-between items-start gap-4 mt-4 flex-wrap"><div style="flex:1;min-width:200px;"><h2 style="font-size:28px;font-weight:900;letter-spacing:-.8px;">${escapeHtml(post.title)}</h2><p class="text-sm text-muted mt-2" style="font-weight:500;">Par <strong>${escapeHtml(post.authorName||'')}</strong> • ${new Date(post.date||0).toLocaleDateString('fr-FR')}</p>${post.description?`<p class="text-sm mt-3" style="color:var(--gris-moyen);font-style:italic;font-size:15px;">${escapeHtml(post.description)}</p>`:''}</div><span class="badge badge-bleu" style="padding:6px 14px;">${escapeHtml(post.tag||'Info')}</span></div>
      </div>
      <div class="read-content" style="background:var(--gris-clair);">
        ${(post.billets||[]).length ? post.billets.map(b => `<div style="background:var(--blanc);border-radius:16px;padding:32px;box-shadow:var(--ombre-sm);margin-bottom:24px;font-size:15px;line-height:1.7;">${b.content}</div>`).join('') : '<div class="card"><div class="card-body" style="text-align:center;padding:40px;"><p class="text-sm text-muted">Aucun billet.</p></div></div>'}
        ${canManage ? `<div class="card mt-5" style="border:none;box-shadow:var(--ombre-lg);"><div class="card-header"><h3>➕ Ajouter un billet</h3></div><div class="card-body" style="padding:32px;">${createEditorHTML()}<button class="btn btn-primary mt-4" id="publish-billet" style="padding:12px 24px;">Publier</button></div></div>` : ''}
      </div>
    </div>
  `;
  document.getElementById('back-posts').addEventListener('click', () => { state.pageContext.openPostId = null; renderBlog(); });
  if (canManage) {
    const editor = new RichEditor(document.querySelector('.rte'));
    document.getElementById('publish-billet').addEventListener('click', async () => {
      const html = editor.getHTML(); if (!stripHTML(html).trim()) { showToast('Vide.', 'error'); return; }
      const p = state.cached.posts.find(x => x._id === post._id);
      if (p) { p.billets = p.billets || []; p.billets.unshift({ id: Date.now(), content: html, date: Date.now() }); await fsSet('posts', post._id, { billets: p.billets }); }
      showToast('Billet publié', 'success'); renderBlog();
    });
  }
}

function renderRessources() {
  const content = document.getElementById('page-wrapper');
  let resources = state.cached.resources;
  
  if (state.currentRole === 'professeur' && state.currentProfile.classesAutorisees && state.currentProfile.classesAutorisees.length > 0) {
    resources = resources.filter(r => state.currentProfile.classesAutorisees.includes(r.classe));
  }

  const canUpload = ['professeur','direction','admin'].includes(state.currentRole);
  const cols = state.cached.resSettings.columns || ['title','matiere','classe','category','file'];
  let headers = '';
  if (cols.includes('title')) headers += '<th>Titre</th>';
  if (cols.includes('matiere')) headers += '<th>Matière</th>';
  if (cols.includes('classe')) headers += '<th>Classe</th>';
  if (cols.includes('category')) headers += '<th>Catégorie</th>';
  if (cols.includes('file')) headers += '<th>Fichier</th>';
  headers += '<th></th>';

  let rows = resources.map(r => {
    let cells = '';
    if (cols.includes('title')) cells += `<td><strong style="font-weight:700;">${escapeHtml(r.title)}</strong></td>`;
    if (cols.includes('matiere')) cells += `<td>${escapeHtml(r.matiere||'')}</td>`;
    if (cols.includes('classe')) cells += `<td><span class="badge badge-gris">${escapeHtml(r.classe||'')}</span></td>`;
    if (cols.includes('category')) cells += `<td><span class="badge badge-${r.category==='Cours'?'bleu':r.category==='Exercices'?'vert':'orange'}">${escapeHtml(r.category||'')}</span></td>`;
    if (cols.includes('file')) cells += `<td>${r.fileName?`<span class="text-xs font-bold" style="color:var(--bleu-accent);">📎 ${escapeHtml(r.fileName)}</span>`:'<span class="text-xs text-muted">—</span>'}</td>`;
    cells += `<td class="actions">${r.file?`<button class="btn btn-xs btn-primary" data-download="${r._id}">⬇️</button>`:''}${canUpload?`<button class="btn btn-xs btn-ghost" data-del-res="${r._id}">🗑️</button>`:''}</td>`;
    return `<tr>${cells}</tr>`;
  }).join('');
  if (!resources.length) rows = `<tr><td colspan="${cols.length+1}" class="text-center text-muted" style="padding:32px;font-size:14px;">Aucune ressource.</td></tr>`;

  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Ressources</h2><p>${resources.length} ressource(s)</p></div>
      <div class="flex gap-2"><button class="btn btn-outline" onclick="window.print()">🖨️ PDF</button>${canUpload?'<button class="btn btn-primary" id="add-res-btn">+ Ajouter</button>':''}</div></div>
      <div class="page-body">
        <div class="card"><div class="card-body p-0"><div class="table-responsive"><table class="data-table"><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table></div></div></div>
      </div>
    </div>
  `;
  document.getElementById('add-res-btn')?.addEventListener('click', () => {
    const cats = state.cached.resSettings.categories || []; const mats = state.cached.resSettings.matieres || [];
    openModal('Ajouter une ressource', `
      <div class="form-group mb-4"><label>Titre *</label><input type="text" id="res-title"></div>
      <div class="form-group mb-4"><label>Matière</label><select id="res-matiere">${mats.map(m=>`<option>${escapeHtml(m)}</option>`).join('')}</select></div>
      <div class="form-group mb-4"><label>Classe</label><select id="res-classe">${['6ème A','6ème B','5ème A','5ème B','4ème A','4ème B','3ème A','3ème B'].map(c=>`<option>${c}</option>`).join('')}</select></div>
      <div class="form-group mb-4"><label>Catégorie</label><select id="res-category">${cats.map(c=>`<option>${escapeHtml(c)}</option>`).join('')}</select></div>
      <div class="form-group"><label>Fichier (max 1 Mo)</label><input type="file" id="res-file"></div>
    `, [
      { text:'Annuler', class:'btn-outline', action: closeModal },
      { text:'Ajouter', class:'btn-primary', action: async () => {
        const title = document.getElementById('res-title').value.trim(); if (!title) { showToast('Titre requis.', 'error'); return; }
        const file = document.getElementById('res-file').files[0]; if (file && file.size > 1048576) { showToast('Fichier trop gros.', 'error'); return; }
        const save = async (data, name, size) => {
          await fsAdd('resources', { title, matiere: document.getElementById('res-matiere').value, classe: document.getElementById('res-classe').value, category: document.getElementById('res-category').value, author: state.currentProfile.id, authorName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), date: Date.now(), file:data, fileName:name, fileSize:size });
          state.cached.resources = await fsGet('resources'); closeModal(); showToast('Ajoutée', 'success'); renderRessources();
        };
        if (file) { const r = new FileReader(); r.onload = () => save(r.result, file.name, file.size); r.readAsDataURL(file); } else save(null, null, 0);
      }}
    ]);
  });
  content.querySelectorAll('[data-download]').forEach(b => b.addEventListener('click', () => {
    const r = state.cached.resources.find(x => x._id === b.dataset.download); if (!r || !r.file) return;
    const a = document.createElement('a'); a.href = r.file; a.download = r.fileName || 'ressource'; a.click();
  }));
  content.querySelectorAll('[data-del-res]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Supprimer ?')) return; await fsDel('resources', b.dataset.delRes);
    state.cached.resources = state.cached.resources.filter(r => r._id !== b.dataset.delRes); showToast('Supprimée', 'success'); renderRessources();
  }));
}

function renderAgenda() {
  const content = document.getElementById('page-wrapper');
  const events = state.cached.agenda;
  const now = new Date(); const year = now.getFullYear(), month = now.getMonth();
  const monthName = now.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  const firstDay = new Date(year, month, 1).getDay(); const daysInMonth = new Date(year, month+1, 0).getDate();
  const startOffset = firstDay===0?6:firstDay-1;
  let cal = '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;text-align:center;font-size:13px;">';
  ['L','M','M','J','V','S','D'].forEach(d => cal += `<div style="font-weight:800;color:var(--gris-moyen);padding:8px 0;">${d}</div>`);
  for (let i=0;i<startOffset;i++) cal += '<div></div>';
  for (let d=1;d<=daysInMonth;d++) {
    const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const has = events.some(e => e.date === ds); const isToday = d === now.getDate();
    cal += `<div style="padding:10px 0;border-radius:8px;position:relative;${isToday?'background:var(--bleu-accent);color:white;font-weight:800;':'color:var(--gris-fonce);font-weight:500;'}">${d}${has?`<div style="position:absolute;bottom:6px;left:50%;transform:translateX(-50%);width:6px;height:6px;background:${isToday?'white':'var(--orange)'};border-radius:50%;"></div>`:''}</div>`;
  }
  cal += '</div>';
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Agenda</h2><p>${events.length} événement(s)</p></div><button class="btn btn-primary" id="add-event-btn">+ Ajouter</button></div>
      <div class="page-body">
        <div class="widget-grid">
          <div class="card"><div class="card-header"><h3 style="text-transform:capitalize;">${monthName}</h3></div><div class="card-body">${cal}</div></div>
          <div class="card"><div class="card-header"><h3>Événements</h3></div><div class="card-body p-0">
            ${events.map(e => `<div style="padding:16px 24px;border-bottom:1px solid var(--gris-clair);display:flex;justify-content:space-between;align-items:center;gap:12px;"><div><div class="font-bold" style="font-size:14px;">${escapeHtml(e.title)}</div><div class="text-xs text-muted mt-1" style="font-weight:500;">${new Date(e.date).toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'})} • ${e.time||''}</div></div><button class="btn btn-sm btn-ghost" data-del-event="${e._id}">🗑️</button></div>`).join('') || '<p class="text-sm text-muted" style="padding:24px;">Aucun événement.</p>'}
          </div></div>
        </div>
      </div>
    </div>
  `;
  document.getElementById('add-event-btn').addEventListener('click', () => {
    openModal('Nouvel événement', `
      <div class="form-group mb-4"><label>Titre</label><input type="text" id="ev-title"></div>
      <div class="form-group mb-4"><label>Date</label><input type="date" id="ev-date"></div>
      <div class="form-group mb-4"><label>Heure</label><input type="time" id="ev-time" value="08:00"></div>
      <div class="form-group"><label>Visibilité</label><select id="ev-vis"><option>Tous</option><option>Ma classe</option><option>Professeurs</option></select></div>
    `, [
      { text:'Annuler', class:'btn-outline', action: closeModal },
      { text:'Ajouter', class:'btn-primary', action: async () => {
        const title = document.getElementById('ev-title').value.trim(); const date = document.getElementById('ev-date').value;
        if (!title || !date) { showToast('Titre et date requis.', 'error'); return; }
        await fsAdd('agenda', { title, date, time: document.getElementById('ev-time').value||'08:00', visibility: document.getElementById('ev-vis').value, badge: document.getElementById('ev-vis').value });
        state.cached.agenda = await fsGet('agenda'); closeModal(); showToast('Ajouté', 'success'); renderAgenda();
      }}
    ]);
  });
  content.querySelectorAll('[data-del-event]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Supprimer ?')) return; await fsDel('agenda', b.dataset.delEvent);
    state.cached.agenda = state.cached.agenda.filter(e => e._id !== b.dataset.delEvent); showToast('Supprimé', 'success'); renderAgenda();
  }));
}

function renderCommunautes() {
  const content = document.getElementById('page-wrapper');
  const communities = state.cached.communities;
  if (state.pageContext.openCommunityId) { const c = communities.find(x => x._id === state.pageContext.openCommunityId); if (c) return renderCommunityView(c); }
  const canCreate = ['professeur','direction','admin'].includes(state.currentRole);
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Communautés</h2><p>${communities.length} espace(s)</p></div>${canCreate?'<button class="btn btn-primary" id="new-community-btn">+ Créer</button>':''}</div>
      <div class="page-body">
        <div class="widget-grid">
          ${communities.map(c => `<div class="card" data-open-comm="${c._id}" style="cursor:pointer;"><div class="card-body" style="padding:24px;"><div class="flex justify-between items-center mb-3"><h3 style="font-size:18px;font-weight:800;">${c.icon||'📘'} ${escapeHtml(c.name)}</h3><span class="badge badge-gris">${(c.members||[]).length} membres</span></div><p class="text-xs text-muted" style="font-weight:600;text-transform:uppercase;letter-spacing:.5px;">${escapeHtml(c.type||'')}</p><p class="text-sm mt-3"><em>${escapeHtml(c.lastPost||'Aucune annonce')}</em></p></div></div>`).join('') || '<p class="text-sm text-muted">Aucune communauté.</p>'}
        </div>
      </div>
    </div>
  `;
  document.getElementById('new-community-btn')?.addEventListener('click', () => {
    openModal('Créer une communauté', `
      <div class="form-group mb-4"><label>Nom</label><input type="text" id="cm-name"></div>
      <div class="form-group mb-4"><label>Type</label><select id="cm-type"><option>classe</option><option>groupe</option></select></div>
      <div class="form-group"><label>Icône</label><input type="text" id="cm-icon" maxlength="2" value="📘"></div>
    `, [
      { text:'Annuler', class:'btn-outline', action: closeModal },
      { text:'Créer', class:'btn-primary', action: async () => {
        const name = document.getElementById('cm-name').value.trim(); if (!name) { showToast('Nom requis.', 'error'); return; }
        await fsAdd('communities', { name, type: document.getElementById('cm-type').value, icon: document.getElementById('cm-icon').value||'📘', members:[state.currentProfile.id], lastPost:'', announcements:[] });
        state.cached.communities = await fsGet('communities'); closeModal(); showToast('Créée', 'success'); renderCommunautes();
      }}
    ]);
  });
  content.querySelectorAll('[data-open-comm]').forEach(el => el.addEventListener('click', () => { state.pageContext.openCommunityId = el.dataset.openComm; renderCommunautes(); }));
}

function renderCommunityView(c) {
  const content = document.getElementById('page-wrapper');
  content.innerHTML = `
    <div class="page">
      <div class="read-header">
        <button class="btn btn-sm btn-ghost" id="back-comm" style="padding-left:0;">← Retour</button>
        <h2 style="margin-top:16px;font-size:24px;font-weight:900;">${c.icon||'📘'} ${escapeHtml(c.name)}</h2>
        <p class="text-sm text-muted mt-2">${(c.members||[]).length} membres</p>
      </div>
      <div class="read-content" style="background:var(--gris-clair);">
        <div class="card" style="box-shadow:var(--ombre-sm);"><div class="card-header"><h3>📢 Annonces</h3></div><div class="card-body">
          ${(c.announcements||[]).length ? c.announcements.map(a => `<div style="padding:16px 0;border-bottom:1px solid var(--gris-clair);"><div class="text-sm"><strong>${escapeHtml(a.authorName||'')}</strong> • <span class="text-xs text-muted">${new Date(a.date||0).toLocaleString('fr-FR')}</span></div><div style="margin-top:10px;font-size:15px;">${a.content}</div></div>`).join('') : '<p class="text-sm text-muted">Aucune annonce.</p>'}
        </div></div>
        <div class="card mt-4" style="box-shadow:var(--ombre-lg);"><div class="card-header"><h3>✏️ Nouvelle annonce</h3></div><div class="card-body" style="padding:32px;">${createEditorHTML()}<button class="btn btn-primary mt-4" id="publish-ann" style="padding:12px 24px;">Publier</button></div></div>
      </div>
    </div>
  `;
  document.getElementById('back-comm').addEventListener('click', () => { state.pageContext.openCommunityId = null; renderCommunautes(); });
  const editor = new RichEditor(document.querySelector('.rte'));
  document.getElementById('publish-ann').addEventListener('click', async () => {
    const html = editor.getHTML(); if (!stripHTML(html).trim()) { showToast('Vide.', 'error'); return; }
    const cFresh = state.cached.communities.find(x => x._id === c._id);
    if (cFresh) { cFresh.announcements = cFresh.announcements || []; cFresh.announcements.unshift({ id: Date.now(), author: state.currentProfile.id, authorName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), content: html, date: Date.now() }); cFresh.lastPost = stripHTML(html).slice(0,60); await fsSet('communities', c._id, { announcements: cFresh.announcements, lastPost: cFresh.lastPost }); }
    showToast('Publiée', 'success'); renderCommunityView(c);
  });
}

function renderSondages() {
  const content = document.getElementById('page-wrapper');
  const surveys = state.cached.surveys;
  const canCreate = ['professeur','direction','admin'].includes(state.currentRole);
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Sondages</h2><p>${surveys.length} sondage(s)</p></div>${canCreate?'<button class="btn btn-primary" id="new-survey-btn">+ Créer</button>':''}</div>
      <div class="page-body">
        ${surveys.map(s => {
          const hasVoted = (s.voters||[]).includes(state.currentProfile.id);
          return `<div class="card mb-4"><div class="card-header"><h3>${escapeHtml(s.title)}</h3><div class="flex gap-2 flex-wrap"><span class="badge badge-gris">${s.type==='single'?'Unique':s.type==='multiple'?'Multiple':'Texte'}</span>${!s.open?'<span class="badge badge-rouge">Fermé</span>':'<span class="badge badge-vert">Ouvert</span>'}</div></div>
          <div class="card-body" style="padding:24px;">
            ${s.description?`<p class="text-sm text-muted mb-4">${escapeHtml(s.description)}</p>`:''}
            ${!s.open ? '<p class="text-sm text-muted" style="font-weight:600;">Sondage fermé.</p>' : s.type==='text' ? `<div class="form-group mb-4"><textarea id="sv-t-${s._id}" rows="3" ${hasVoted?'disabled':''}></textarea></div><button class="btn btn-primary" data-submit-text="${s._id}" ${hasVoted?'disabled':''}>${hasVoted?'Déjà répondu':'Répondre'}</button>` : `<div class="choice-list mb-4">${s.options.map((o,i) => `<label class="choice-item" style="padding:14px 18px;"><input type="${s.type==='single'?'radio':'checkbox'}" name="sv-${s._id}" value="${i}" ${hasVoted?'disabled':''}><span style="font-weight:600;font-size:14px;">${escapeHtml(o)}</span></label>`).join('')}</div><button class="btn btn-primary" data-submit-survey="${s._id}" ${hasVoted?'disabled':''}>${hasVoted?'Déjà voté':'Voter'}</button>`}
            <button class="btn btn-outline" data-results-survey="${s._id}" style="margin-left:12px;">Résultats</button>
          </div></div>`;
        }).join('') || '<div class="card"><div class="card-body"><p class="text-sm text-muted">Aucun sondage.</p></div></div>'}
      </div>
    </div>
  `;
  document.getElementById('new-survey-btn')?.addEventListener('click', () => {
    openModal('Créer un sondage', `
      <div class="form-group mb-4"><label>Question *</label><input type="text" id="sv-title"></div>
      <div class="form-group mb-4"><label>Description</label><input type="text" id="sv-desc"></div>
      <div class="form-group mb-4"><label>Type</label><select id="sv-type"><option value="single">Unique</option><option value="multiple">Multiple</option><option value="text">Texte</option></select></div>
      <div class="form-group"><label>Options (1 par ligne)</label><textarea id="sv-options" rows="4"></textarea></div>
    `, [
      { text:'Annuler', class:'btn-outline', action: closeModal },
      { text:'Créer', class:'btn-primary', action: async () => {
        const title = document.getElementById('sv-title').value.trim(); const type = document.getElementById('sv-type').value;
        if (!title) { showToast('Question requise.', 'error'); return; }
        let options = []; if (type !== 'text') { options = document.getElementById('sv-options').value.split('\n').map(o=>o.trim()).filter(Boolean); if (options.length < 2) { showToast('Min. 2 options.', 'error'); return; } }
        await fsAdd('surveys', { title, description: document.getElementById('sv-desc').value.trim(), author: state.currentProfile.id, authorName: `${state.currentProfile.prenom||''} ${state.currentProfile.nom||''}`.trim(), date: Date.now(), type, options, votes:options.map(()=>0), anonymous:false, responses:[], voters:[], open:true });
        state.cached.surveys = await fsGet('surveys'); closeModal(); showToast('Créé', 'success'); renderSondages();
      }}
    ]);
  });
  content.querySelectorAll('[data-submit-survey]').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.submitSurvey; const s = state.cached.surveys.find(x => x._id === id); if (!s) return;
    const sel = [...document.querySelectorAll(`input[name="sv-${id}"]:checked`)].map(i=>parseInt(i.value));
    if (!sel.length) { showToast('Sélectionnez.', 'error'); return; }
    const votes = [...s.votes]; sel.forEach(i => votes[i]++); const voters = [...(s.voters||[]), state.currentProfile.id];
    await fsSet('surveys', id, { votes, voters }); s.votes = votes; s.voters = voters; showToast('Voté', 'success'); renderSondages();
  }));
  content.querySelectorAll('[data-submit-text]').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.submitText; const txt = document.getElementById(`sv-t-${id}`).value.trim();
    if (!txt) { showToast('Vide.', 'error'); return; }
    const s = state.cached.surveys.find(x => x._id === id); if (!s) return;
    const responses = [...(s.responses||[]), txt]; const voters = [...(s.voters||[]), state.currentProfile.id];
    await fsSet('surveys', id, { responses, voters }); s.responses = responses; s.voters = voters; showToast('Enregistré', 'success'); renderSondages();
  }));
  content.querySelectorAll('[data-results-survey]').forEach(b => b.addEventListener('click', () => {
    const s = state.cached.surveys.find(x => x._id === b.dataset.resultsSurvey); if (!s) return;
    const total = s.votes.reduce((a,b)=>a+b,0) || 1;
    openModal(`Résultats — ${escapeHtml(s.title)}`, `
      ${s.options.map((o,i) => `<div class="mb-4"><div class="flex justify-between text-sm mb-2" style="font-weight:700;"><span>${escapeHtml(o)}</span><span>${s.votes[i]} (${Math.round(s.votes[i]/total*100)}%)</span></div><div style="height:10px;background:var(--gris-clair);border-radius:5px;overflow:hidden;"><div style="height:100%;width:${s.votes[i]/total*100}%;background:var(--bleu-accent);border-radius:5px;"></div></div></div>`).join('')}
      ${(s.responses||[]).length ? `<hr style="margin:24px 0;border:none;border-top:1px solid var(--gris-clair);"><p class="text-sm font-bold mb-3">Réponses :</p>${s.responses.map(r=>`<div style="background:var(--gris-clair);padding:12px 16px;border-radius:8px;margin-bottom:8px;font-size:14px;">${escapeHtml(r)}</div>`).join('')}` : ''}
    `, [{ text:'Fermer', class:'btn-outline', action: closeModal }]);
  }));
}

function renderAnnuaire() {
  const content = document.getElementById('page-wrapper');
  const people = state.cached.accounts.filter(a => a.active !== false);
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Annuaire</h2><p>${people.length} contact(s)</p></div><div class="flex gap-2"><button class="btn btn-outline" onclick="window.print()">🖨️ PDF</button><input type="text" id="ann-search" placeholder="Rechercher…" style="padding:10px 16px;border:1.5px solid var(--gris-bordure);border-radius:10px;font-size:14px;width:250px;outline:none;background:var(--blanc);color:var(--gris-fonce);"></div></div>
      <div class="page-body">
        <div class="card"><div class="card-body p-0"><div class="table-responsive"><table class="data-table" id="ann-table"><thead><tr><th>Nom</th><th>Rôle</th><th>Fonction / Matière</th><th>Email</th><th>Actions</th></tr></thead><tbody>
              ${people.map(p => `<tr><td><strong style="font-weight:700;">${escapeHtml((p.prenom||'')+' '+(p.nom||''))}</strong></td><td><span class="badge badge-${roleBadgeColor(p.role)}">${getRoleLabel(p.role)}</span></td><td>${escapeHtml(p.fonction || p.matiere || p.classe || '—')}</td><td class="text-xs text-muted" style="font-weight:500;">${escapeHtml(p.email||'—')}</td><td class="actions"><button class="btn btn-sm btn-primary" data-msg-to="${escapeAttr(p.id)}" title="Envoyer un message">✉️</button><button class="btn btn-sm btn-outline" data-fiche-user="${escapeAttr(p.id)}" title="Voir la fiche">📋</button></td></tr>`).join('')}
            </tbody></table></div></div></div>
      </div>
    </div>
  `;
  document.getElementById('ann-search').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase(); document.querySelectorAll('#ann-table tbody tr').forEach(tr => tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none');
  });
  content.querySelectorAll('[data-msg-to]').forEach(b => b.addEventListener('click', () => {
    const toId = b.dataset.msgTo; const acc = state.cached.accounts.find(a => a.id === toId);
    if (acc) navigateTo('messagerie', { compose: true, replyTo: acc.id, replyToName: `${acc.prenom} ${acc.nom}` });
  }));
  content.querySelectorAll('[data-fiche-user]').forEach(b => b.addEventListener('click', () => { openAccountFiche(b.dataset.ficheUser); }));
}

function roleBadgeColor(role) { return { admin:'rouge', direction:'violet', cpe:'orange', professeur:'orange', parent:'vert', eleve:'bleu' }[role]||'gris'; }

function renderMonCompte() {
  const content = document.getElementById('page-wrapper');
  const p = state.currentProfile;
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Mon compte</h2><p>Gérez vos informations</p></div></div>
      <div class="page-body">
        <div class="widget-grid">
          <div class="card"><div class="card-header"><h3>👤 Informations</h3></div><div class="card-body" style="padding:32px;">
            <div class="form-group mb-4"><label>Identifiant</label><input type="text" value="${escapeAttr(p.id)}" disabled style="background:var(--gris-clair);color:var(--gris-moyen);"></div>
            <div class="form-group mb-4"><label>Prénom</label><input type="text" id="acc-prenom" value="${escapeAttr(p.prenom||'')}"></div>
            <div class="form-group mb-4"><label>Nom</label><input type="text" id="acc-nom" value="${escapeAttr(p.nom||'')}"></div>
            <div class="form-group mb-4"><label>Portable</label><input type="tel" id="acc-tel" value="${escapeAttr(p.telephone||'')}" placeholder="06 12 34 56 78"></div>
            <div class="form-group mb-4"><label>Signature messagerie</label><textarea id="acc-signature" rows="3" placeholder="Ex: M. Dupont, Professeur de Maths">${escapeHtml(p.signature||'')}</textarea></div>
            <button class="btn btn-primary" id="save-profile" style="padding:12px 24px;">💾 Enregistrer</button>
          </div></div>
          <div class="card"><div class="card-header"><h3>🔒 Mot de passe</h3></div><div class="card-body" style="padding:32px;">
            <div class="form-group mb-4"><label>Actuel</label><input type="password" id="pwd-old"></div>
            <div class="form-group mb-4"><label>Nouveau</label><input type="password" id="pwd-new"></div>
            <div class="form-group mb-4"><label>Confirmer</label><input type="password" id="pwd-confirm"></div>
            <button class="btn btn-primary" id="change-pwd" style="padding:12px 24px;">Changer</button>
          </div></div>
        </div>
      </div>
    </div>
  `;
  document.getElementById('save-profile').addEventListener('click', async () => {
    const data = { prenom: document.getElementById('acc-prenom').value.trim() || p.prenom, nom: document.getElementById('acc-nom').value.trim() || p.nom, telephone: document.getElementById('acc-tel').value.trim(), signature: document.getElementById('acc-signature').value.trim() };
    await fsSet('accounts', p._id, data); Object.assign(state.currentProfile, data);
    state.cached.accounts = state.cached.accounts.map(a => a._id === p._id ? { ...a, ...data } : a); updateUserUI(); logAction('PROFILE_UPDATE', ''); showToast('Profil enregistré', 'success');
  });
  document.getElementById('change-pwd').addEventListener('click', async () => {
    const old = document.getElementById('pwd-old').value; const nw = document.getElementById('pwd-new').value; const cf = document.getElementById('pwd-confirm').value;
    if (p.password !== old) { showToast('Mot de passe actuel incorrect.', 'error'); return; }
    if (nw.length < 6) { showToast('Trop court.', 'error'); return; }
    if (nw !== cf) { showToast('Confirmation différente.', 'error'); return; }
    await fsSet('accounts', p._id, { password: nw, tempPassword: null }); state.currentProfile.password = nw; logAction('PASSWORD_CHANGE', ''); showToast('Modifié', 'success');
  });
}

function renderAdministration() {
  const content = document.getElementById('page-wrapper');
  const accounts = state.cached.accounts;
  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Administration</h2><p>Console d'administration</p></div><span class="badge badge-violet" style="padding:8px 16px;font-size:13px;">${getRoleLabel(state.currentRole)}</span></div>
      <div class="page-body">
        <div class="widget-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));">
          <div class="stat-card"><div class="stat-icon bleu">👥</div><div class="stat-content"><div class="stat-value">${accounts.length}</div><div class="stat-label">Comptes</div></div></div>
          <div class="stat-card"><div class="stat-icon vert">✅</div><div class="stat-content"><div class="stat-value">${accounts.filter(a=>a.active!==false).length}</div><div class="stat-label">Actifs</div></div></div>
          <div class="stat-card"><div class="stat-icon rouge">📋</div><div class="stat-content"><div class="stat-value">${state.cached.logs.length}</div><div class="stat-label">Logs</div></div></div>
        </div>
        <div class="widget-grid">
          <div class="card"><div class="card-header"><h3>👥 Comptes</h3><button class="btn btn-sm btn-primary" id="btn-accounts">Ouvrir</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">Créer, modifier, désactiver.</p></div></div>
          <div class="card"><div class="card-header"><h3>🔗 Services & Liens</h3><button class="btn btn-sm btn-primary" id="btn-services">Gérer</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">${state.cached.services.length} service(s).</p></div></div>
          <div class="card"><div class="card-header"><h3>📚 Ressources</h3><button class="btn btn-sm btn-primary" id="btn-res-settings">Configurer</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">Colonnes, catégories.</p></div></div>
          <div class="card"><div class="card-header"><h3>🏷️ Fonctions</h3><button class="btn btn-sm btn-primary" id="btn-functions">Gérer</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">Attribuer des rôles.</p></div></div>
          <div class="card"><div class="card-header"><h3>📧 Messagerie</h3><button class="btn btn-sm btn-primary" id="btn-msg-settings">Paramètres</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">Configurer.</p></div></div>
          <div class="card"><div class="card-header"><h3>🔑 Permissions</h3><button class="btn btn-sm btn-primary" id="btn-perms">Ouvrir</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">Modules par rôle.</p></div></div>
          <div class="card"><div class="card-header"><h3>👥 Groupes</h3><button class="btn btn-sm btn-primary" id="btn-groups">Gérer</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">${state.cached.destGroups.length} groupe(s)</p></div></div>
          <div class="card"><div class="card-header"><h3>📢 Message Flash</h3><button class="btn btn-sm btn-primary" id="btn-flash">Configurer</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">${state.cached.flashMessage.active ? 'Actif' : 'Inactif'}</p></div></div>
          <div class="card"><div class="card-header"><h3>📋 Logs</h3><button class="btn btn-sm btn-outline" id="btn-logs">Consulter</button></div><div class="card-body"><p class="text-sm text-muted" style="font-weight:500;">${state.cached.logs.length} action(s)</p></div></div>
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-accounts').addEventListener('click', openAccountsManager);
  document.getElementById('btn-services').addEventListener('click', openServicesManager);
  document.getElementById('btn-res-settings').addEventListener('click', openResSettingsManager);
  document.getElementById('btn-functions').addEventListener('click', openFunctionsManager);
  document.getElementById('btn-msg-settings').addEventListener('click', openMessageAdmin);
  document.getElementById('btn-perms').addEventListener('click', openPermissionsManager);
  document.getElementById('btn-groups').addEventListener('click', openGroupsManager);
  document.getElementById('btn-flash').addEventListener('click', openFlashMessageManager);
  document.getElementById('btn-logs').addEventListener('click', openLogsViewer);
}

function openAccountsManager() {
  const accounts = [...state.cached.accounts].sort((a,b)=>(ROLE_RANK[b.role]||0)-(ROLE_RANK[a.role]||0));
  const canCreate = hasRank('direction');
  const classes = [...new Set(state.cached.accounts.map(a => a.classe).filter(Boolean))];
  const rows = accounts.map(a => {
    const manageable = canManageRole(a.role) && a.id !== state.currentProfile.id;
    return `<tr>
      <td style="width:50px;"><input type="checkbox" class="bulk-checkbox" data-id="${escapeAttr(a._id)}" ${!manageable?'disabled':''} style="width:18px;height:18px;accent-color:var(--bleu-accent);"></td>
      <td><strong style="font-weight:700;">${escapeHtml((a.prenom||'')+' '+(a.nom||''))}</strong><br><span class="text-xs text-muted" style="font-weight:500;">ID: <code>${escapeHtml(a.id)}</code>${a.fonction?` • <em>${escapeHtml(a.fonction)}</em>`:''}</span></td>
      <td><span class="badge badge-${roleBadgeColor(a.role)}">${getRoleLabel(a.role)}</span><br><span class="text-xs text-muted">${escapeHtml(a.classe || '—')}</span></td>
      <td>${a.active!==false?'<span class="badge badge-vert">Actif</span>':'<span class="badge badge-rouge">Désactivé</span>'}</td>
      <td class="actions"><button class="btn btn-sm btn-outline" data-fiche="${escapeAttr(a._id)}">📋</button>${manageable?`<button class="btn btn-sm btn-danger" data-del="${escapeAttr(a._id)}">🗑️</button>`:''}</td>
    </tr>`;
  }).join('');
  const bulkRoles = Object.keys(ROLE_RANK).filter(r => canManageRole(r));
  openModal('Gestion des comptes', `
    <div class="flex justify-between items-center mb-4 flex-wrap gap-3">
      <p class="text-sm text-muted" style="font-weight:600;">${accounts.length} compte(s)</p>
      <div class="flex gap-2" style="flex-wrap:wrap;">
        <button class="btn btn-outline" onclick="window.print()">🖨️ PDF</button>
        <input type="text" id="acc-search" placeholder="🔍 Rechercher…" style="padding:10px 16px;border:1.5px solid var(--gris-bordure);border-radius:8px;font-size:13px;width:200px;outline:none;background:var(--blanc);color:var(--gris-fonce);">
        ${canCreate?'<button class="btn btn-outline" id="import-acc-btn">📥 Importer CSV</button><button class="btn btn-primary" id="create-acc-btn">+ Créer</button>':''}
      </div>
    </div>
    <div style="background:var(--gris-clair);padding:16px;border-radius:12px;margin-bottom:24px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
      <label class="text-sm font-bold" style="margin:0;color:var(--gris-fonce);">Action groupée :</label>
      <select id="bulk-role-select" style="padding:8px 12px;border-radius:8px;border:1.5px solid var(--gris-bordure);font-size:13px;font-weight:600;background:var(--blanc);color:var(--gris-fonce);">
        <option value="">-- Rôle --</option>
        ${bulkRoles.map(r => `<option value="${r}">${getRoleLabel(r)}</option>`).join('')}
      </select>
      <select id="bulk-class-select" style="padding:8px 12px;border-radius:8px;border:1.5px solid var(--gris-bordure);font-size:13px;font-weight:600;background:var(--blanc);color:var(--gris-fonce);">
        <option value="">-- Classe --</option>
        ${classes.map(c => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('')}
      </select>
      <button class="btn btn-primary btn-sm" id="bulk-apply-btn">Appliquer</button>
      <button class="btn btn-outline btn-sm" id="bulk-group-btn" style="display:none;">Créer un groupe</button>
    </div>
    <div class="table-responsive">
      <table class="data-table">
        <thead><tr><th style="width:50px;"><input type="checkbox" id="bulk-select-all" style="width:18px;height:18px;accent-color:var(--bleu-accent);cursor:pointer;"></th><th>Utilisateur</th><th>Rôle / Classe</th><th>Statut</th><th>Actions</th></tr></thead>
        <tbody id="accounts-tbody">${rows}</tbody>
      </table>
    </div>
  `, [{ text:'Fermer', class:'btn-outline', action: closeModal }], true);
  
  document.getElementById('import-acc-btn')?.addEventListener('click', openImportAccountsModal);
  document.getElementById('create-acc-btn')?.addEventListener('click', openCreateAccountForm);
  document.getElementById('acc-search').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase(); document.querySelectorAll('#accounts-tbody tr').forEach(tr => tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none');
  });
  document.getElementById('bulk-select-all').addEventListener('change', (e) => { document.querySelectorAll('.bulk-checkbox:not(:disabled)').forEach(cb => cb.checked = e.target.checked); });
  
  document.querySelectorAll('.bulk-checkbox').forEach(cb => cb.addEventListener('change', () => {
    const checked = [...document.querySelectorAll('.bulk-checkbox:checked')];
    document.getElementById('bulk-group-btn').style.display = checked.length > 0 ? 'block' : 'none';
  }));

  document.getElementById('bulk-apply-btn').addEventListener('click', async () => {
    const newRole = document.getElementById('bulk-role-select').value;
    const newClass = document.getElementById('bulk-class-select').value;
    if (!newRole && !newClass) { showToast('Sélectionnez un rôle ou une classe.', 'error'); return; }
    const checked = [...document.querySelectorAll('.bulk-checkbox:checked')].map(cb => cb.dataset.id);
    if (!checked.length) { showToast('Aucun compte sélectionné.', 'error'); return; }
    if (!confirm(`Appliquer à ${checked.length} compte(s) ?`)) return;
    
    const batch = F().writeBatch(DB());
    let count = 0;
    for (const id of checked) {
      const data = {};
      if (newRole) { if (id === state.currentProfile._id && newRole !== 'admin' && newRole !== 'direction') continue; data.role = newRole; }
      if (newClass) data.classe = newClass;
      
      const ref = F().doc(DB(), 'accounts', id);
      batch.update(ref, data);
      
      const acc = state.cached.accounts.find(a => a._id === id); if (acc) Object.assign(acc, data); 
      count++;
    }
    await batch.commit();
    logAction('BULK_UPDATE', `${count} comptes`); showToast(`${count} comptes mis à jour.`, 'success'); openAccountsManager();
  });

  document.getElementById('bulk-group-btn').addEventListener('click', async () => {
    const checked = [...document.querySelectorAll('.bulk-checkbox:checked')].map(cb => cb.dataset.id);
    if (!checked.length) return;
    const name = prompt("Nom du groupe :");
    if (!name || !name.trim()) return;
    await fsAdd('destGroups', { name: name.trim(), members: checked });
    state.cached.destGroups = await fsGet('destGroups');
    showToast('Groupe créé avec succès.', 'success');
    openGroupsManager();
  });

  document.querySelectorAll('[data-fiche]').forEach(b => b.addEventListener('click', () => openAccountFiche(b.dataset.fiche)));
  document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    const acc = state.cached.accounts.find(a => a._id === b.dataset.del);
    if (!acc || !canManageRole(acc.role) || acc.id === state.currentProfile.id) { showToast('Impossible.', 'error'); return; }
    if (!confirm(`Supprimer ${acc.id} ?`)) return;
    await fsDel('accounts', b.dataset.del); state.cached.accounts = state.cached.accounts.filter(a => a._id !== b.dataset.del);
    logAction('ACC_DELETE', acc.id); showToast('Supprimé', 'success'); closeModal(); openAccountsManager();
  }));
}

// IMPORTATION CSV AVEC 3 COLONNES (Nom, Prénom, Classe)
function openImportAccountsModal() {
  openModal('Importer des comptes (Excel/CSV)', `
    <div class="form-group mb-4">
      <label>Collez vos données (Format : Nom, Prénom, Classe/Matière)</label>
      <textarea id="csv-data" rows="8" placeholder="Dupont, Jean, 6ème A&#10;Martin, Sophie, Mathématiques&#10;Bernard, Lucas, 6ème A"></textarea>
      <p class="form-hint">Séparez par une virgule. L'identifiant (ex: <code>dupont.jean</code>) sera généré automatiquement. La 3ème colonne est optionnelle.</p>
    </div>
    <div class="form-group mb-4">
      <label>Rôle de ces utilisateurs</label>
      <select id="csv-role">
        <option value="eleve">Élève</option>
        <option value="professeur">Professeur</option>
        <option value="parent">Parent</option>
        <option value="cpe">CPE</option>
        <option value="direction">Direction</option>
      </select>
    </div>
    <div class="form-group">
      <label>Mot de passe par défaut</label>
      <input type="text" id="csv-pwd" value="demo123">
    </div>
  `, [
    { text: 'Annuler', class: 'btn-outline', action: closeModal },
    { text: '📥 Importer', class: 'btn-primary', action: async () => {
      const raw = document.getElementById('csv-data').value.trim();
      const role = document.getElementById('csv-role').value;
      const pwd = document.getElementById('csv-pwd').value.trim() || 'demo123';
      if (!raw) { showToast('Aucune donnée.', 'error'); return; }
      
      const lines = raw.split('\n');
      let count = 0;
      const batch = F().writeBatch(DB());
      
      for (let line of lines) {
        line = line.trim();
        if (!line) continue;
        
        let parts = line.split(/,|\t/).map(s => s.trim());
        if (parts.length < 2) continue; 
        
        const nomRaw = parts[0];
        const prenomRaw = parts[1];
        const classeRaw = parts[2] || '';
        
        const slugify = (str) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, '');
        
        const id = `${slugify(nomRaw)}.${slugify(prenomRaw)}`;
        
        const newAcc = {
          id, 
          prenom: prenomRaw, 
          nom: nomRaw, 
          role, 
          password: pwd, 
          tempPassword: pwd, 
          active: true, 
          createdAt: new Date().toISOString()
        };
        
        if (role === 'professeur') newAcc.matiere = classeRaw;
        else newAcc.classe = classeRaw;
        
        const docRef = F().doc(DB(), 'accounts', id);
        batch.set(docRef, newAcc, { merge: true });
        count++;
      }
      
      if (count === 0) { showToast('Aucune ligne valide trouvée.', 'error'); return; }
      
      await batch.commit();
      state.cached.accounts = await fsGet('accounts');
      logAction('ACC_IMPORT', `${count} comptes importés`);
      closeModal();
      showToast(`${count} compte(s) importé(s) !`, 'success');
      openAccountsManager();
    }}
  ], true);
}

function openAccountFiche(id) {
  const acc = state.cached.accounts.find(a => a._id === id); if (!acc) return;
  const self = isSelf(acc.id);
  const canManage = canManageRole(acc.role) && !self;
  const canSeeFull = canManageRole(acc.role) || self || hasRank('direction');
  if (!canSeeFull) {
    openModal('Fiche contact', `
      <div class="fiche-grid mb-4">
        <div class="fiche-field"><span class="label">Nom complet</span><span class="value">${escapeHtml((acc.prenom||'')+' '+(acc.nom||''))}</span></div>
        <div class="fiche-field"><span class="label">Rôle</span><span class="value">${getRoleLabel(acc.role)}</span></div>
        ${acc.fonction?`<div class="fiche-field"><span class="label">Fonction</span><span class="value">${escapeHtml(acc.fonction)}</span></div>`:''}
        <div class="fiche-field"><span class="label">Classe / Matière</span><span class="value">${escapeHtml(acc.classe||acc.matiere||'—')}</span></div>
      </div>
    `, [
      { text:'Fermer', class:'btn-outline', action: closeModal },
      { text:'✉️ Envoyer un message', class:'btn-primary', action: () => { closeModal(); navigateTo('messagerie', { compose: true, replyTo: acc.id, replyToName: `${acc.prenom} ${acc.nom}` }); }}
    ]);
    return;
  }
  const allowedRoles = Object.keys(ROLE_RANK).filter(r => canManageRole(r) || r === acc.role);
  const allowedFuncs = state.cached.functions || [];
  const allClasses = ['6ème A','6ème B','5ème A','5ème B','4ème A','4ème B','3ème A','3ème B'];
  
  // Ajout du lien Carnet dans la fiche
  const carnetLink = acc.role === 'eleve' ? `<div class="mt-4"><button class="btn btn-outline w-full" onclick="closeModal(); navigateTo('carnet'); state.selectedCarnetStudent='${acc.id}'; renderCarnet();">📖 Voir le Carnet de Correspondance</button></div>` : '';

  openModal(`Fiche — ${escapeHtml(acc.id)}`, `
    <div class="fiche-grid mb-5">
      <div class="fiche-field"><span class="label">ID</span><span class="value mono">${escapeHtml(acc.id)}</span></div>
      <div class="fiche-field"><span class="label">Email</span><span class="value">${escapeHtml(acc.email||'—')}</span></div>
      <div class="fiche-field"><span class="label">Mot de passe temp.</span><span class="value mono">${escapeHtml(acc.tempPassword||'—')}</span></div>
      <div class="fiche-field"><span class="label">Statut</span><span class="value" style="color:${acc.active!==false?'var(--vert)':'var(--rouge)'};">${acc.active!==false?'✅ Actif':'⛔ Désactivé'}</span></div>
    </div>
    ${carnetLink}
    ${canManage ? `
      <div class="form-group mb-4"><label>Prénom</label><input type="text" id="f-prenom" value="${escapeAttr(acc.prenom||'')}"></div>
      <div class="form-group mb-4"><label>Nom</label><input type="text" id="f-nom" value="${escapeAttr(acc.nom||'')}"></div>
      <div class="form-group mb-4"><label>Email</label><input type="email" id="f-email" value="${escapeAttr(acc.email||'')}"></div>
      <div class="form-group mb-4"><label>Téléphone</label><input type="tel" id="f-tel" value="${escapeAttr(acc.telephone||'')}"></div>
      <div class="form-group mb-4"><label>Classe / Matière</label><input type="text" id="f-classe" value="${escapeAttr(acc.classe || acc.matiere || '')}"></div>
      <div class="form-group mb-4"><label>Rôle</label><select id="f-role">${allowedRoles.map(r=>`<option value="${r}" ${r===acc.role?'selected':''}>${getRoleLabel(r)}</option>`).join('')}</select></div>
      <div class="form-group mb-4"><label>Fonction</label><select id="f-fonction"><option value="">— Aucune —</option>${allowedFuncs.map(f=>`<option value="${escapeAttr(f)}" ${f===acc.fonction?'selected':''}>${escapeHtml(f)}</option>`).join('')}</select></div>
      
      ${acc.role === 'professeur' ? `
      <div class="form-group mb-4">
         <label>Classes autorisées (Ressources)</label>
         <div class="module-check-grid">
            ${allClasses.map(c => `<label class="module-check"><input type="checkbox" value="${c}" class="teacher-class-check" ${acc.classesAutorisees?.includes(c) ? 'checked' : ''}><span>${c}</span></label>`).join('')}
         </div>
      </div>` : ''}

      <div class="form-group mb-4"><label>Nouveau mot de passe temporaire</label><input type="text" id="f-pwd" placeholder="Laisser vide"></div>
    ` : self ? `<p class="text-sm text-muted mb-4">C'est votre fiche. Pour modifier vos informations, allez dans <strong>Mon Compte</strong>.</p>` : `<p class="text-sm text-muted mb-4">Lecture seule.</p>`}
  `, [
    { text:'Fermer', class:'btn-outline', action: closeModal },
    ...(canManage ? [{ text:'Enregistrer', class:'btn-primary', action: async () => {
      const a = state.cached.accounts.find(x => x._id === id); if (!a) return;
      const nr = document.getElementById('f-role').value;
      if (!canManageRole(nr) && nr !== a.role) { showToast('Non autorisé.', 'error'); return; }
      const data = { prenom: document.getElementById('f-prenom').value.trim() || a.prenom, nom: document.getElementById('f-nom').value.trim() || a.nom, email: document.getElementById('f-email').value.trim(), telephone: document.getElementById('f-tel').value.trim(), role: nr, fonction: document.getElementById('f-fonction').value };
      const classeVal = document.getElementById('f-classe').value.trim();
      if (a.role === 'professeur') data.matiere = classeVal; else data.classe = classeVal;
      
      if (nr === 'professeur') {
         data.classesAutorisees = [...document.querySelectorAll('.teacher-class-check:checked')].map(cb => cb.value);
      }

      const np = document.getElementById('f-pwd').value.trim(); if (np) { data.password = np; data.tempPassword = np; }
      await fsSet('accounts', id, data); Object.assign(a, data); logAction('ACC_EDIT', a.id);
      showToast('Enregistré', 'success'); closeModal(); openAccountsManager();
    }}] : [])
  ], true);
}

function openCreateAccountForm() {
  const allowedRoles = Object.keys(ROLE_RANK).filter(r => canManageRole(r));
  const allowedFuncs = state.cached.functions || [];
  openModal('Créer un compte', `
    <div class="form-group mb-4"><label>ID *</label><input type="text" id="nc-id" placeholder="Ex: lmartin"></div>
    <div class="form-group mb-4"><label>Prénom</label><input type="text" id="nc-prenom"></div>
    <div class="form-group mb-4"><label>Nom</label><input type="text" id="nc-nom"></div>
    <div class="form-group mb-4"><label>Email</label><input type="email" id="nc-email"></div>
    <div class="form-group mb-4"><label>Mot de passe provisoire</label><input type="text" id="nc-pwd" value="demo123"></div>
    <div class="form-group mb-4"><label>Type</label><select id="nc-type"><option value="interne">Interne</option><option value="externe">Externe</option></select></div>
    <div class="form-group mb-4"><label>Rôle</label><select id="nc-role">${allowedRoles.map(r=>`<option value="${r}">${getRoleLabel(r)}</option>`).join('')}</select></div>
    <div class="form-group mb-4"><label>Fonction</label><select id="nc-fonction"><option value="">— Aucune —</option>${allowedFuncs.map(f=>`<option value="${escapeAttr(f)}">${escapeHtml(f)}</option>`).join('')}</select></div>
    <div class="form-group"><label>Classe / Matière</label><input type="text" id="nc-classe"></div>
  `, [
    { text:'Annuler', class:'btn-outline', action: closeModal },
    { text:'Créer', class:'btn-primary', action: async () => {
      const id = document.getElementById('nc-id').value.trim().toLowerCase();
      const role = document.getElementById('nc-role').value;
      if (!id || !/^[a-z0-9._-]+$/.test(id)) { showToast('ID invalide.', 'error'); return; }
      if (!canManageRole(role)) { showToast('Non autorisé.', 'error'); return; }
      if (state.cached.accounts.find(a => a.id === id)) { showToast('ID pris.', 'error'); return; }
      const pwd = document.getElementById('nc-pwd').value.trim() || 'demo123';
      const classeVal = document.getElementById('nc-classe').value.trim();
      const newAcc = { id, prenom: document.getElementById('nc-prenom').value.trim(), nom: document.getElementById('nc-nom').value.trim(), email: document.getElementById('nc-email').value.trim(), role, fonction: document.getElementById('nc-fonction').value, type: document.getElementById('nc-type').value, password: pwd, tempPassword: pwd, active:true, createdAt: new Date().toISOString() };
      if (role === 'professeur') newAcc.matiere = classeVal; else newAcc.classe = classeVal;
      await fsSet('accounts', id, newAcc); state.cached.accounts.push({ _id: id, ...newAcc });
      logAction('ACC_CREATE', id); showToast('Créé', 'success'); closeModal(); openAccountsManager();
    }}
  ]);
}

function openGroupsManager() {
  const groups = state.cached.destGroups;
  openModal('Gestion des Groupes', `
    <div class="flex justify-between items-center mb-4">
      <p class="text-sm text-muted">${groups.length} groupe(s) de destinataires</p>
      <button class="btn btn-primary" id="btn-add-new-group">+ Nouveau Groupe</button>
    </div>
    <div class="table-responsive">
      <table class="data-table">
        <thead><tr><th>Nom du groupe</th><th>Membres</th><th>Actions</th></tr></thead>
        <tbody>
          ${groups.map(g => `<tr>
            <td><strong>👥 ${escapeHtml(g.name)}</strong></td>
            <td><span class="badge badge-gris">${(g.members||[]).length} membres</span></td>
            <td class="actions">
              <button class="btn btn-sm btn-outline" onclick="editGroup('${g._id}')">✏️ Modifier</button>
              <button class="btn btn-sm btn-danger" onclick="deleteGroup('${g._id}')">🗑️</button>
            </td>
          </tr>`).join('') || '<tr><td colspan="3" class="text-center text-muted" style="padding:24px;">Aucun groupe créé.</td></tr>'}
        </tbody>
      </table>
    </div>
  `, [{ text:'Fermer', class:'btn-outline', action: closeModal }], true);

  document.getElementById('btn-add-new-group').addEventListener('click', () => editGroup(null));
}

window.deleteGroup = async (id) => {
  if (!confirm('Supprimer ce groupe ? Les messages déjà envoyés ne seront pas affectés.')) return;
  await fsDel('destGroups', id);
  state.cached.destGroups = state.cached.destGroups.filter(g => g._id !== id);
  showToast('Groupe supprimé.', 'success');
  openGroupsManager();
};

window.editGroup = (id) => {
  const isNew = !id;
  const group = isNew ? { name: '', members: [] } : state.cached.destGroups.find(g => g._id === id);
  if (!group) return;

  let selectedMembers = new Set(group.members || []);
  const accounts = state.cached.accounts.filter(a => a.active !== false);

  openModal(isNew ? 'Créer un groupe' : 'Modifier le groupe', `
    <div class="form-group mb-4">
      <label>Nom du groupe *</label>
      <input type="text" id="eg-name" value="${escapeAttr(group.name)}" placeholder="Ex: 6ème A, Profs de Maths...">
    </div>
    
    <div class="flex gap-2 mb-3">
      <input type="text" id="eg-search" placeholder="🔍 Rechercher un nom, une classe, un rôle..." style="flex:1; padding:10px 14px; border:1.5px solid var(--gris-bordure); border-radius:8px; outline:none; background:var(--blanc); color:var(--gris-fonce); font-size:13px;">
      <select id="eg-filter-role" style="padding:10px 14px; border:1.5px solid var(--gris-bordure); border-radius:8px; font-size:13px; background:var(--blanc); color:var(--gris-fonce); font-weight:600;">
        <option value="">Tous</option>
        <option value="eleve">Élèves</option>
        <option value="professeur">Profs</option>
        <option value="parent">Parents</option>
        <option value="cpe">CPE</option>
      </select>
    </div>

    <div class="flex justify-between items-center mb-2" style="padding: 0 8px;">
      <span class="text-xs text-muted" style="font-weight:700;">SÉLECTION (<span id="eg-count">${selectedMembers.size}</span>)</span>
      <button class="btn btn-xs btn-outline" id="eg-select-all">Tout sélectionner (filtré)</button>
    </div>

    <div class="module-check-grid" id="eg-user-list" style="max-height: 250px; overflow-y:auto; border:1px solid var(--gris-bordure); border-radius:10px; padding:10px;">
      <!-- Rempli par JS -->
    </div>
  `, [
    { text: 'Annuler', class: 'btn-outline', action: closeModal },
    { text: '💾 Enregistrer', class: 'btn-primary', action: async () => {
      const name = document.getElementById('eg-name').value.trim();
      if (!name) { showToast('Le nom du groupe est requis.', 'error'); return; }
      if (selectedMembers.size === 0) { showToast('Sélectionnez au moins une personne.', 'error'); return; }

      const data = { name, members: [...selectedMembers] };
      
      if (isNew) {
        await fsAdd('destGroups', data);
      } else {
        await fsSet('destGroups', id, data);
      }
      
      state.cached.destGroups = await fsGet('destGroups');
      logAction(isNew ? 'GROUP_CREATE' : 'GROUP_EDIT', name);
      closeModal();
      showToast(isNew ? 'Groupe créé !' : 'Groupe mis à jour !', 'success');
      openGroupsManager();
    }}
  ], true);

  function renderList() {
    const q = document.getElementById('eg-search').value.toLowerCase();
    const filterRole = document.getElementById('eg-filter-role').value;
    const listContainer = document.getElementById('eg-user-list');
    
    const filtered = accounts.filter(a => {
      if (filterRole && a.role !== filterRole) return false;
      if (q) {
        const txt = `${a.prenom} ${a.nom} ${a.id} ${a.classe || ''} ${a.matiere || ''} ${getRoleLabel(a.role)}`.toLowerCase();
        if (!txt.includes(q)) return false;
      }
      return true;
    }).sort((a,b) => (a.nom||'').localeCompare(b.nom||''));

    if (!filtered.length) {
      listContainer.innerHTML = '<div class="text-xs text-muted text-center p-4">Aucun résultat pour cette recherche.</div>';
      return;
    }

    listContainer.innerHTML = filtered.map(a => {
      const isChecked = selectedMembers.has(a.id) ? 'checked' : '';
      const subtext = a.role === 'professeur' ? (a.matiere || '') : (a.classe || '');
      return `<label class="module-check" style="margin:0; padding:10px; border:none; border-bottom:1px solid var(--gris-clair);">
        <input type="checkbox" class="eg-user-cb" value="${escapeAttr(a.id)}" ${isChecked}>
        <div style="display:flex;flex-direction:column;flex:1;">
          <span style="font-weight:700;">${escapeHtml(a.prenom||'')} ${escapeHtml(a.nom||'')}</span>
          <span style="font-size:11px;color:var(--gris-moyen);">${escapeHtml(subtext)} • ${getRoleLabel(a.role)}</span>
        </div>
      </label>`;
    }).join('');

    listContainer.querySelectorAll('.eg-user-cb').forEach(cb => {
      cb.addEventListener('change', (e) => {
        if (e.target.checked) selectedMembers.add(e.target.value);
        else selectedMembers.delete(e.target.value);
        document.getElementById('eg-count').textContent = selectedMembers.size;
      });
    });
  }

  renderList();

  document.getElementById('eg-search').addEventListener('input', renderList);
  document.getElementById('eg-filter-role').addEventListener('change', renderList);
  
  document.getElementById('eg-select-all').addEventListener('click', () => {
    const cbs = document.querySelectorAll('.eg-user-cb');
    const allChecked = [...cbs].every(cb => cb.checked);
    
    cbs.forEach(cb => {
      cb.checked = !allChecked;
      if (!allChecked) selectedMembers.add(cb.value);
      else selectedMembers.delete(cb.value);
    });
    
    document.getElementById('eg-select-all').textContent = allChecked ? 'Tout sélectionner (filtré)' : 'Tout désélectionner';
    document.getElementById('eg-count').textContent = selectedMembers.size;
  });
};

function openMessageAdmin() {
  const s = state.msgSettings;
  openModal('Messagerie — Configuration', `
    <div class="param-section"><h4>Général</h4>
      <div class="param-row"><div class="desc"><strong>Activer la messagerie</strong></div><label class="switch"><input type="checkbox" data-set="enabled" ${s.enabled!==false?'checked':''}><span class="slider"></span></label></div>
      <div class="param-row"><div class="desc"><strong>Messages internes</strong></div><label class="switch"><input type="checkbox" data-set="allowInternal" ${s.allowInternal!==false?'checked':''}><span class="slider"></span></label></div>
      <div class="param-row"><div class="desc"><strong>Messages externes</strong></div><label class="switch"><input type="checkbox" data-set="allowExternal" ${s.allowExternal?'checked':''}><span class="slider"></span></label></div>
    </div>
    <div class="param-section"><h4>Restrictions Élèves</h4>
      <div class="param-row"><div class="desc"><strong>Élèves → Élèves</strong><span>Si désactivé, les élèves ne peuvent écrire qu'aux adultes.</span></div><label class="switch"><input type="checkbox" data-set="allowStudentToStudent" ${s.allowStudentToStudent?'checked':''}><span class="slider"></span></label></div>
    </div>
    <button class="btn btn-primary" id="save-msg-settings" style="padding:12px 24px;">💾 Enregistrer</button>
  `, [{ text:'Fermer', class:'btn-outline', action: closeModal }], true);
  document.getElementById('save-msg-settings').addEventListener('click', async () => {
    const ns = { ...s }; document.querySelectorAll('[data-set]').forEach(el => { const k = el.dataset.set; ns[k] = el.type === 'checkbox' ? el.checked : el.value; });
    await fsSaveMsgSettings(ns); logAction('MSG_SETTINGS', ''); showToast('Enregistré', 'success');
  });
}

function openPermissionsManager() {
  const perms = JSON.parse(JSON.stringify(state.permissions || DEFAULT_PERMISSIONS));
  const roles = Object.keys(ROLE_RANK).sort((a,b)=>ROLE_RANK[b]-ROLE_RANK[a]);
  let activeRole = roles[0];
  function render() {
    const list = perms[activeRole] || [];
    const canEdit = canManageRole(activeRole);
    document.getElementById('modal-body').innerHTML = `
      <div class="tabs">${roles.map(r=>`<button class="tab ${r===activeRole?'active':''}" data-r="${r}">${getRoleLabel(r)}</button>`).join('')}</div>
      ${!canEdit?'<div class="maintenance-banner" style="margin:0 0 24px 0;"><strong>🔒 Lecture seule</strong></div>':''}
      <div class="perm-grid" style="display:grid;gap:12px;">${ALL_MODULES.map(m => `<div class="perm-row" style="padding:16px;border:1px solid var(--gris-bordure);border-radius:12px;"><div class="perm-name" style="font-weight:700;">${NAV_LABELS[m]||m}</div><label class="switch"><input type="checkbox" ${list.includes(m)?'checked':''} ${!canEdit?'disabled':''} data-m="${m}"><span class="slider"></span></label></div>`).join('')}</div>
    `;
    document.querySelectorAll('[data-r]').forEach(b=>b.addEventListener('click',()=>{activeRole=b.dataset.r;render();}));
    document.querySelectorAll('[data-m]').forEach(cb=>cb.addEventListener('change',()=>{
      const m = cb.dataset.m; const arr = perms[activeRole] || [];
      if (cb.checked) { if (!arr.includes(m)) arr.push(m); } else { const i = arr.indexOf(m); if (i>-1) arr.splice(i,1); }
      if (!arr.includes('dashboard')) arr.push('dashboard'); perms[activeRole] = arr;
    }));
    document.getElementById('modal-footer').innerHTML='';
    const cancel = document.createElement('button'); cancel.className='btn btn-outline'; cancel.textContent='Annuler'; cancel.addEventListener('click',closeModal);
    const save = document.createElement('button'); save.className='btn btn-primary'; save.textContent='Enregistrer'; save.disabled=!canEdit;
    save.addEventListener('click', async () => { await fsSavePermissions(perms); logAction('PERMS_UPDATE', activeRole); showToast('Enregistré','success'); closeModal(); updateSidebar(); });
    document.getElementById('modal-footer').appendChild(cancel); document.getElementById('modal-footer').appendChild(save);
  }
  openModal('Permissions', '', [], true); render();
}

function openResSettingsManager() {
  const rs = JSON.parse(JSON.stringify(state.cached.resSettings));
  const cols = [{id:'title',label:'Titre'},{id:'matiere',label:'Matière'},{id:'classe',label:'Classe'},{id:'category',label:'Catégorie'},{id:'file',label:'Fichier'}];
  function renderModal() {
    document.getElementById('modal-body').innerHTML = `
      <div class="param-section"><h4>Colonnes visibles</h4><div class="module-check-grid">${cols.map(c => `<label class="module-check ${rs.columns.includes(c.id)?'checked':''}"><input type="checkbox" value="${c.id}" data-col ${rs.columns.includes(c.id)?'checked':''}><span>${c.label}</span></label>`).join('')}</div></div>
      <div class="param-section"><h4>Catégories</h4><div class="flex gap-2 flex-wrap mb-3">${rs.categories.map((c,i)=>`<span class="badge badge-bleu" style="padding:6px 12px;">${escapeHtml(c)} <button data-del-cat="${i}" style="background:none;border:none;color:#1E40AF;cursor:pointer;font-size:16px;margin-left:4px;">×</button></span>`).join('')}</div><div class="flex gap-2"><input type="text" id="new-cat" placeholder="Nouvelle catégorie" style="flex:1;padding:10px;border:1.5px solid var(--gris-bordure);border-radius:8px;"><button class="btn btn-outline" id="add-cat-btn">Ajouter</button></div></div>
      <div class="param-section"><h4>Matières</h4><div class="flex gap-2 flex-wrap mb-3">${rs.matieres.map((m,i)=>`<span class="badge badge-vert" style="padding:6px 12px;">${escapeHtml(m)} <button data-del-mat="${i}" style="background:none;border:none;color:#047857;cursor:pointer;font-size:16px;margin-left:4px;">×</button></span>`).join('')}</div><div class="flex gap-2"><input type="text" id="new-mat" placeholder="Nouvelle matière" style="flex:1;padding:10px;border:1.5px solid var(--gris-bordure);border-radius:8px;"><button class="btn btn-outline" id="add-mat-btn">Ajouter</button></div></div>
    `;
    document.getElementById('add-cat-btn').onclick = () => { const v = document.getElementById('new-cat').value.trim(); if(v){ rs.categories.push(v); renderModal(); } };
    document.getElementById('add-mat-btn').onclick = () => { const v = document.getElementById('new-mat').value.trim(); if(v){ rs.matieres.push(v); renderModal(); } };
    document.querySelectorAll('[data-del-cat]').forEach(b => b.onclick = () => { rs.categories.splice(parseInt(b.dataset.delCat),1); renderModal(); });
    document.querySelectorAll('[data-del-mat]').forEach(b => b.onclick = () => { rs.matieres.splice(parseInt(b.dataset.delMat),1); renderModal(); });
    document.querySelectorAll('[data-col]').forEach(cb => cb.onchange = () => { if(cb.checked) rs.columns.push(cb.value); else rs.columns = rs.columns.filter(c => c !== cb.value); });
  }
  openModal('Paramètres des Ressources', '', [
    { text:'Annuler', class:'btn-outline', action: () => openAdministration() },
    { text:'Enregistrer', class:'btn-primary', action: async () => { await fsSet('settings', 'resources', rs); state.cached.resSettings = rs; showToast('Enregistré', 'success'); closeModal(); openAdministration(); }}
  ], true); renderModal();
}

function openFunctionsManager() {
  let funcs = [...state.cached.functions];
  function renderModal() {
    document.getElementById('modal-body').innerHTML = `
      <div class="param-section"><h4>Liste des fonctions</h4><div class="flex gap-2 flex-wrap mb-4">${funcs.map((f,i)=>`<span class="badge badge-violet" style="padding:8px 16px;">${escapeHtml(f)} <button data-del-fn="${i}" style="background:none;border:none;color:#6D28D9;cursor:pointer;margin-left:8px;font-size:16px;">×</button></span>`).join('')}</div><div class="flex gap-2"><input type="text" id="new-fn" placeholder="Nouvelle fonction" style="flex:1;padding:10px;border:1.5px solid var(--gris-bordure);border-radius:8px;"><button class="btn btn-primary" id="add-fn-btn">Ajouter</button></div></div>
    `;
    document.getElementById('add-fn-btn').onclick = () => { const v = document.getElementById('new-fn').value.trim(); if(v){ funcs.push(v); renderModal(); } };
    document.querySelectorAll('[data-del-fn]').forEach(b => b.onclick = () => { funcs.splice(parseInt(b.dataset.delFn),1); renderModal(); });
  }
  openModal('Gestion des fonctions', '', [
    { text:'Annuler', class:'btn-outline', action: () => openAdministration() },
    { text:'Enregistrer', class:'btn-primary', action: async () => { await fsSet('functions', 'list', { list: funcs }); state.cached.functions = funcs; showToast('Enregistré', 'success'); closeModal(); openAdministration(); }}
  ], true); renderModal();
}

function openServicesManager() {
  const services = state.cached.services;
  const rows = services.map(s => `<tr><td><strong>${s.icon||'🔗'} ${escapeHtml(s.name)}</strong><br><span class="text-xs text-muted">${escapeHtml(s.url)}</span></td><td>${(s.roles||[]).length?(s.roles||[]).map(r=>`<span class="badge badge-bleu" style="margin-right:4px;">${getRoleLabel(r)}</span>`).join(''):'<span class="badge badge-gris">Tous</span>'}</td><td class="actions"><button class="btn btn-sm btn-danger" data-del-serv="${s._id}">🗑️</button></td></tr>`).join('');
  openModal('Gestion des services', `
    <div class="flex justify-between items-center mb-4"><p class="text-sm text-muted">${services.length} service(s)</p><button class="btn btn-primary" id="add-serv-btn">+ Ajouter</button></div>
    <div class="table-responsive"><table class="data-table"><thead><tr><th>Service</th><th>Visibilité</th><th>Actions</th></tr></thead><tbody>${rows||'<tr><td colspan="3" class="text-center text-muted" style="padding:24px;">Aucun.</td></tr>'}</tbody></table></div>
  `, [{ text:'Fermer', class:'btn-outline', action: closeModal }], true);
  document.getElementById('add-serv-btn').addEventListener('click', () => {
    openModal('Ajouter un service', `
      <div class="form-group mb-4"><label>Nom *</label><input type="text" id="serv-name"></div>
      <div class="form-group mb-4"><label>URL *</label><input type="url" id="serv-url" placeholder="https://..."></div>
      <div class="form-group mb-4"><label>Icône</label><input type="text" id="serv-icon" value="🔗" maxlength="2"></div>
      <div class="form-group mb-4"><label>Description</label><input type="text" id="serv-desc"></div>
      <div class="form-group"><label>Rôles autorisés</label><div class="module-check-grid">${Object.keys(ROLE_RANK).map(r => `<label class="module-check"><input type="checkbox" value="${r}" data-role-serv><span>${getRoleLabel(r)}</span></label>`).join('')}</div></div>
    `, [
      { text:'Annuler', class:'btn-outline', action: () => openServicesManager() },
      { text:'Ajouter', class:'btn-primary', action: async () => {
        const name = document.getElementById('serv-name').value.trim(); const url = document.getElementById('serv-url').value.trim();
        if (!name || !url) { showToast('Requis.', 'error'); return; }
        const roles = [...document.querySelectorAll('[data-role-serv]:checked')].map(cb => cb.value);
        await fsAdd('services', { name, url, icon: document.getElementById('serv-icon').value || '🔗', desc: document.getElementById('serv-desc').value.trim(), roles });
        state.cached.services = await fsGet('services'); showToast('Ajouté', 'success'); openServicesManager();
      }}
    ]);
  });
  document.querySelectorAll('[data-del-serv]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Supprimer ?')) return; await fsDel('services', b.dataset.delServ);
    state.cached.services = state.cached.services.filter(s => s._id !== b.dataset.delServ); showToast('Supprimé', 'success'); openServicesManager();
  }));
}

function openFlashMessageManager() {
  const fm = state.cached.flashMessage;
  openModal('Message Flash', `
    <div class="form-group mb-4"><label>Titre du message</label><input type="text" id="fm-title" value="${escapeAttr(fm.title||'')}" placeholder="Ex: Information importante"></div>
    <div class="form-group mb-4"><label>Texte du message</label><textarea id="fm-text" rows="4">${escapeHtml(fm.text||'')}</textarea></div>
    <div class="form-group mb-4">
      <label>Couleur du bandeau</label>
      <select id="fm-color">
        <option value="bleu" ${fm.color==='bleu'?'selected':''}>Bleu</option>
        <option value="vert" ${fm.color==='vert'?'selected':''}>Vert</option>
        <option value="rouge" ${fm.color==='rouge'?'selected':''}>Rouge</option>
        <option value="orange" ${fm.color==='orange'?'selected':''}>Orange</option>
        <option value="violet" ${fm.color==='violet'?'selected':''}>Violet</option>
      </select>
    </div>
    <div class="param-row"><div class="desc"><strong>Activer le bandeau</strong></div><label class="switch"><input type="checkbox" id="fm-active" ${fm.active?'checked':''}><span class="slider"></span></label></div>
  `, [
    { text:'Annuler', class:'btn-outline', action: closeModal },
    { text:'Enregistrer', class:'btn-primary', action: async () => {
      const data = { title: document.getElementById('fm-title').value.trim(), text: document.getElementById('fm-text').value.trim(), color: document.getElementById('fm-color').value, active: document.getElementById('fm-active').checked };
      await fsSet('flashMessage', 'main', data);
      state.cached.flashMessage = data;
      logAction('FLASH_UPDATE', data.text);
      showToast('Bandeau mis à jour', 'success');
      closeModal(); renderAdministration();
    }}
  ]);
}

function openLogsViewer() {
  const logs = state.cached.logs;
  openModal('Journal d\'audit', `
    <div style="max-height:500px;overflow-y:auto;">
      ${logs.length ? logs.slice(0,100).map(l=>`<div style="padding:16px 0;border-bottom:1px solid var(--gris-clair);"><div class="text-sm"><strong style="color:var(--bleu-accent);">${escapeHtml(l.action)}</strong> ${l.details?'— '+escapeHtml(l.details):''}</div><div class="text-xs text-muted mt-1">${escapeHtml(l.userName||l.user)} • ${l.date}</div></div>`).join('') : '<p class="text-sm text-muted">Aucune action.</p>'}
    </div>
  `, [{text:'Fermer',class:'btn-outline',action:closeModal}], true);
}

function renderBlocage() {
  const content = document.getElementById('page-wrapper');
  const m = state.cached.maintenance;
  const blocked = m.blockedModules || [];
  const blockedRoles = m.blockedRoles || [];
  const scheduled = m.scheduled || { start: '', end: '' };
  
  let schedStart = scheduled.start ? new Date(scheduled.start).toISOString().slice(0,16) : '';
  let schedEnd = scheduled.end ? new Date(scheduled.end).toISOString().slice(0,16) : '';

  content.innerHTML = `
    <div class="page">
      <div class="page-header"><div><h2>Blocage & Maintenance</h2><p>Gérez l'accès à l'ENT</p></div></div>
      <div class="page-body">
        ${m.active || scheduled.start ? `<div class="maintenance-banner active" style="margin:0 0 24px 0;"><strong>⚠️ ENT actuellement bloqué ou programmé</strong></div>`:''}
        
        <div class="widget-grid">
          <!-- BLOCAGE IMMEDIAT -->
          <div class="card"><div class="card-header"><h3>🔒 Blocage immédiat</h3></div><div class="card-body" style="padding:32px;">
            <div class="form-group mb-4">
              <label style="display:flex; align-items:center; gap:12px; cursor:pointer;">
                <label class="switch"><input type="checkbox" id="bt-active" ${m.active?'checked':''}><span class="slider"></span></label>
                <span style="font-weight:700;">Activer le blocage</span>
              </label>
            </div>
            
            <div class="form-group mb-4"><label>Message d'information</label><textarea id="bm" rows="3" placeholder="Ex: Maintenance technique en cours...">${escapeHtml(m.message||'')}</textarea></div>
            
            <label style="font-size:14px;font-weight:700;display:block;margin-bottom:12px;">Rôles à bloquer (si vide, tout le monde est bloqué sauf admin)</label>
            <div class="module-check-grid">
              ${Object.keys(ROLE_RANK).filter(r => r !== 'admin').map(role => `
                <label class="module-check ${blockedRoles.includes(role) ? 'checked' : ''}">
                  <input type="checkbox" ${blockedRoles.includes(role) ? 'checked' : ''} data-brole="${role}">
                  <span>${getRoleLabel(role)}</span>
                </label>
              `).join('')}
            </div>
            
            <button class="btn btn-primary mt-5 w-full" id="save-bl-active" style="padding:12px 24px;">💾 Appliquer</button>
          </div></div>

          <!-- MAINTENANCE PROGRAMMEE -->
          <div class="card"><div class="card-header"><h3>📅 Maintenance Programmée</h3></div><div class="card-body" style="padding:32px;">
             <p class="text-sm text-muted mb-4">L'ENT bloquera automatiquement l'accès aux rôles sélectionnés pendant cette période.</p>
             
             <div class="form-group mb-4"><label>Date/heure de DÉBUT</label><input type="datetime-local" id="sched-start" value="${schedStart}"></div>
             <div class="form-group mb-4"><label>Date/heure de FIN</label><input type="datetime-local" id="sched-end" value="${schedEnd}"></div>
             
             <p class="text-sm text-muted">Les rôles à bloquer sont les mêmes que pour le blocage immédiat.</p>
             
             <div class="flex gap-2 mt-4">
               <button class="btn btn-primary" id="save-sched" style="flex:1;">💾 Planifier</button>
               <button class="btn btn-outline" id="clear-sched" style="flex:1;">Effacer</button>
             </div>
          </div></div>
          
          <!-- BLOCAGE DES MODULES -->
          <div class="card"><div class="card-header"><h3>🧩 Modules spécifiques</h3></div><div class="card-body" style="padding:32px;">
             <p class="text-sm text-muted mb-4">Bloquer l'accès à des modules précis (ex: Messagerie, Agenda) sans bloquer tout l'ENT.</p>
             <div class="module-check-grid">
              ${ALL_MODULES.filter(x=>!['administration','blocage','moncompte'].includes(x)).map(mod=>`<label class="module-check ${blocked.includes(mod)?'checked':''}"><input type="checkbox" ${blocked.includes(mod)?'checked':''} data-bmod="${mod}"><span>${NAV_LABELS[mod]||mod}</span></label>`).join('')}
             </div>
             <button class="btn btn-primary mt-5 w-full" id="save-bl-modules" style="padding:12px 24px;">💾 Appliquer</button>
          </div></div>
        </div>
      </div>
    </div>
  `;
  
  // Gestion des événements
  let nbRoles = [...blockedRoles];
  document.querySelectorAll('[data-brole]').forEach(cb => cb.addEventListener('change', () => {
    const role = cb.dataset.brole;
    if (cb.checked) { if (!nbRoles.includes(role)) nbRoles.push(role); cb.closest('.module-check').classList.add('checked'); }
    else { nbRoles = nbRoles.filter(x=>x!==role); cb.closest('.module-check').classList.remove('checked'); }
  }));

  let nbModules = [...blocked];
  document.querySelectorAll('[data-bmod]').forEach(cb => cb.addEventListener('change', () => {
    const mod = cb.dataset.bmod;
    if (cb.checked) { if (!nbModules.includes(mod)) nbModules.push(mod); cb.closest('.module-check').classList.add('checked'); }
    else { nbModules = nbModules.filter(x=>x!==mod); cb.closest('.module-check').classList.remove('checked'); }
  }));

  document.getElementById('save-bl-active').addEventListener('click', async () => {
    const active = document.getElementById('bt-active').checked;
    const msg = document.getElementById('bm').value.trim();
    if (active && !msg) { showToast('Message requis.','error'); return; }
    if (active !== m.active && !confirm('Confirmer le blocage immédiat ?')) return;
    
    await fsSet('maintenance', 'main', { active, message: msg, blockedRoles: nbRoles });
    Object.assign(state.cached.maintenance, { active, message: msg, blockedRoles: nbRoles });
    logAction('MAINTENANCE_IMMEDIATE', `${active?'ON':'OFF'}`);
    showToast('Blocage immédiat enregistré.', 'success');
    renderBlocage(); updateSidebar();
  });
  
  document.getElementById('save-bl-modules').addEventListener('click', async () => {
    await fsSet('maintenance', 'main', { blockedModules: nbModules });
    Object.assign(state.cached.maintenance, { blockedModules: nbModules });
    logAction('MAINTENANCE_MODULES', '');
    showToast('Modules bloqués enregistrés.', 'success');
    renderBlocage();
  });

  document.getElementById('save-sched').addEventListener('click', async () => {
    const startVal = document.getElementById('sched-start').value;
    const endVal = document.getElementById('sched-end').value;
    if (!startVal || !endVal) { showToast('Remplissez les deux dates.', 'error'); return; }
    if (new Date(startVal) >= new Date(endVal)) { showToast('La fin doit être après le début.', 'error'); return; }
    
    const scheduled = { start: new Date(startVal).getTime(), end: new Date(endVal).getTime() };
    await fsSet('maintenance', 'main', { scheduled, blockedRoles: nbRoles });
    Object.assign(state.cached.maintenance, { scheduled, blockedRoles: nbRoles });
    logAction('MAINTENANCE_SCHEDULED', `Du ${new Date(scheduled.start).toLocaleString('fr-FR')} au ${new Date(scheduled.end).toLocaleString('fr-FR')}`);
    showToast('Maintenance programmée.', 'success');
    renderBlocage(); updateSidebar();
  });

  document.getElementById('clear-sched').addEventListener('click', async () => {
    if (!confirm('Annuler la maintenance programmée ?')) return;
    await fsSet('maintenance', 'main', { scheduled: null });
    state.cached.maintenance.scheduled = null;
    showToast('Maintenance annulée.', 'success');
    renderBlocage(); updateSidebar();
  });
}

function setupModal() {
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  document.getElementById('sidebar-header').addEventListener('click', () => navigateTo('dashboard'));
  document.getElementById('user-menu').addEventListener('click', () => {
    const p = state.currentProfile; if (!p) return;
    openModal('Mon profil', `
      <div class="form-group mb-4"><label>Identifiant</label><input type="text" value="${escapeAttr(p.id)}" disabled style="background:var(--gris-clair);"></div>
      <div class="form-group mb-4"><label>Nom</label><input type="text" value="${escapeAttr((p.prenom||'')+' '+(p.nom||''))}" disabled style="background:var(--gris-clair);"></div>
      <div class="form-group"><label>Rôle</label><input type="text" value="${getRoleLabel(state.currentRole)}" disabled style="background:var(--gris-clair);"></div>
    `, [
      {text:'Mon compte',class:'btn-outline',action:()=>{closeModal();navigateTo('moncompte');}},
      {text:'Déconnexion',class:'btn-danger',action:()=>{closeModal();handleLogout();}}
    ]);
  });
  document.getElementById('notifications-btn').addEventListener('click', () => {
    const unread = getUnreadCount();
    openModal('Notifications', unread>0?`<p class="text-sm">Vous avez <strong>${unread}</strong> message(s) non lu(s).</p>`:'<p class="text-sm text-muted">Aucune notification.</p>', [{text:'Fermer',class:'btn-outline',action:closeModal}]);
    document.getElementById('notif-dot').style.display='none';
  });
  document.getElementById('global-search-input').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') { const q = e.target.value.trim(); if (!q) return; navigateTo('search', { query: q }); }
  });
}

function setupMobileMenu() {
  const toggle = document.getElementById('mobile-toggle'); const sidebar = document.getElementById('sidebar'); const overlay = document.getElementById('sidebar-overlay'); const icon = document.getElementById('mobile-icon');
  toggle.addEventListener('click', () => {
    const isOpen = sidebar.classList.contains('open');
    if (isOpen) { sidebar.classList.remove('open'); overlay.classList.remove('active'); icon.innerHTML = '<path d="M3 6h18M3 12h18M3 18h18"/>'; }
    else { sidebar.classList.add('open'); overlay.classList.add('active'); icon.innerHTML = '<path d="M18 6L6 18M6 6l12 12"/>'; }
  });
  overlay.addEventListener('click', () => { sidebar.classList.remove('open'); overlay.classList.remove('active'); icon.innerHTML = '<path d="M3 6h18M3 12h18M3 18h18"/>'; });
}

function openModal(title, body, buttons, large=false) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = body;
  document.getElementById('modal').classList.toggle('modal-lg', large);
  const footer = document.getElementById('modal-footer'); footer.innerHTML = '';
  (buttons||[]).forEach(b => { const el = document.createElement('button'); el.className = `btn ${b.class}`; el.textContent = b.text; el.addEventListener('click', b.action); footer.appendChild(el); });
  document.getElementById('modal-overlay').classList.add('active');
}
function closeModal() { document.getElementById('modal-overlay').classList.remove('active'); }

function showToast(message, type='info') {
  const c = document.getElementById('toast-container'); const t = document.createElement('div');
  t.className = `toast ${type}`; t.textContent = message; c.appendChild(t);
  setTimeout(() => { t.style.opacity='0'; t.style.transform='translateX(40px)'; t.style.transition='.3s'; setTimeout(()=>t.remove(),300); }, 3500);
}
