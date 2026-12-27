/* Corrections et nouveautés Educ75 : à charger après le script principal */
(() => {
  // Retire le code dangereux des messages et publications
  const propre = html => {
    const d = new DOMParser().parseFromString(html || '', 'text/html');
    d.querySelectorAll('script,iframe,object,embed,style,link,meta,form,svg,math').forEach(e => e.remove());
    d.body.querySelectorAll('*').forEach(e => [...e.attributes].forEach(a => e.removeAttribute(a.name)));
    return d.body.innerHTML;
  };
  window.stripHTML = h => (new DOMParser().parseFromString(h || '', 'text/html').body.textContent || '').replace(/[<>]/g, '');

  const lire = window.fsGet;
  window.fsGet = async col => (await lire(col)).map(x => {
    if (col === 'messages') x.body = propre(x.body);
    if (col === 'posts') (x.billets || []).forEach(b => b.content = propre(b.content));
    if (col === 'communities') (x.announcements || []).forEach(a => a.content = propre(a.content));
    if (col === 'destGroups') x.id = x._id; // les groupes de destinataires fonctionnent
    return x;
  });

  // Nouveau module Devoirs
  ALL_MODULES.push('devoirs');
  NAV_LABELS.devoirs = 'Devoirs';
  NAV_SECTIONS.principal.splice(1, 0, 'devoirs');
  const droits = window.fsGetPermissions;
  window.fsGetPermissions = async () => {
    const p = await droits();
    if (!Object.values(p).some(l => l.includes('devoirs')))
      ['eleve','parent','professeur','direction','admin'].forEach(r => p[r] && p[r].push('devoirs'));
    return p;
  };

  // Le blocage des modules est enfin appliqué
  const acces = window.hasModule;
  window.hasModule = async m => {
    const bloque = (state.cached.maintenance.blockedModules || []).includes(m);
    return !(bloque && state.currentRole !== 'admin') && acces(m);
  };

  let devoirs = [];
  const jour = () => new Date().toLocaleDateString('sv-SE');
  const visibles = () => devoirs.filter(d => d.date >= jour() &&
    (state.currentRole !== 'eleve' || d.classe === state.currentProfile.classe))
    .sort((a, b) => a.date.localeCompare(b.date));
  const carte = d => `<article class="carte"><span class="badge">${escapeHtml(d.matiere)}</span>
    <h2>${escapeHtml(d.titre)}</h2><p>Pour le ${new Date(d.date + 'T12:00').toLocaleDateString('fr-FR')} · ${escapeHtml(d.classe)}</p></article>`;
  const charger = async () => { devoirs = await lire('devoirs'); };
  const liste = () => visibles().map(carte).join('') || '<p>Aucun devoir à venir.</p>';

  async function pageDevoirs() {
    const zone = document.getElementById('content-area');
    try { await charger(); } catch (e) { showToast('Impossible de lire les devoirs.', 'error'); }
    if (state.currentPage !== 'devoirs') return;
    const prof = ['professeur','direction','admin'].includes(state.currentRole);
    zone.innerHTML = `<div class="page-body"><h1>Devoirs</h1>${prof ? `<div class="card"><div class="card-body">
      <input id="dv-t" placeholder="Travail à faire"><input id="dv-m" placeholder="Matière">
      <input id="dv-c" placeholder="Classe (ex : 5ème A)"><input id="dv-d" type="date">
      <button class="btn btn-primary" id="dv-ok">Ajouter le devoir</button></div></div>` : ''}${liste()}</div>`;
    document.getElementById('dv-ok')?.addEventListener('click', async () => {
      const v = i => document.getElementById(i).value.trim();
      const d = { titre: v('dv-t'), matiere: v('dv-m'), classe: v('dv-c'), date: v('dv-d') };
      if (Object.values(d).some(x => !x)) return showToast('Remplissez les quatre champs.', 'error');
      try { await fsAdd('devoirs', d); showToast('Devoir ajouté', 'success'); pageDevoirs(); }
      catch (e) { showToast('Enregistrement impossible.', 'error'); }
    });
  }

  // Bulles d'alerte : hors de la zone de page, pour ne plus disparaître
  const alertes = document.createElement('div');
  document.getElementById('content-area').before(alertes);
  window.showMaintenanceBanner = () => {
    const m = state.cached.maintenance;
    const textes = state.cached.posts.filter(p => p.tag === 'Urgent' && Date.now() - p.date < 3 * 864e5).map(p => p.title);
    if (m.active) textes.unshift(m.message || 'ENT en maintenance.');
    alertes.innerHTML = textes.map(t => `<div class="urgence">${escapeHtml(t)}</div>`).join('');
  };
  const fenetre = window.openModal;
  window.openModal = (...args) => {
    fenetre(...args);
    document.getElementById('np-tag')?.add(new Option('Urgent'));
  };

  const afficher = window.renderPage;
  window.renderPage = page => {
    if (page !== 'devoirs') return afficher(page);
    showMaintenanceBanner();
    pageDevoirs();
  };

  const accueil = window.renderDashboard;
  window.renderDashboard = async () => {
    accueil();
    if (!(await hasModule('devoirs'))) return;
    try { await charger(); } catch (e) { return; }
    if (state.currentPage === 'dashboard')
      document.querySelector('#content-area .page-body')?.insertAdjacentHTML('afterbegin', `<h2>À faire bientôt</h2>${visibles().slice(0, 3).map(carte).join('') || '<p>Aucun devoir à venir.</p>'}`);
  };

  // Le point rouge n'apparaît que s'il y a des messages non lus
  const menu = window.updateSidebar;
  window.updateSidebar = async () => {
    await menu();
    document.getElementById('notif-dot').style.display = getUnreadCount() ? '' : 'none';
  };
  document.body.insertAdjacentHTML('beforeend', '<footer>Liberté · Égalité · Fraternité</footer>');
})();
