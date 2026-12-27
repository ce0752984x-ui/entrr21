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

/* Agenda, messagerie, comptes, sondages et menu */
(() => {
  const equipe = () => ['professeur','cpe','direction','admin'].includes(state.currentRole);
  const envelopper = (nom, apres) => {
    const avant = window[nom];
    window[nom] = (...a) => { const r = avant(...a); apres(...a); return r; };
  };

  // Agenda : visibilité respectée
  const lire = window.fsGet;
  window.fsGet = async col => {
    const l = await lire(col);
    if (col !== 'agenda') return l;
    const moi = state.currentProfile || {};
    return l.filter(e => e.auteur === moi.id || ['direction','admin'].includes(state.currentRole)
      || (e.visibility === 'Professeurs' ? state.currentRole === 'professeur'
        : e.visibility === 'Ma classe' ? !!e.classe && e.classe === moi.classe : true))
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  };
  const ajouter = window.fsAdd;
  window.fsAdd = (col, d) => ajouter(col, col !== 'agenda' ? d
    : { ...d, auteur: state.currentProfile.id, classe: state.currentProfile.classe || '' });
  // Seule l'équipe du collège ajoute ou supprime un événement
  envelopper('renderAgenda', () => {
    if (!equipe()) document.querySelectorAll('#add-event-btn,[data-del-event]').forEach(b => b.remove());
  });

  // Messagerie : réglages interne / externe appliqués
  document.addEventListener('click', ev => {
    if (!ev.target.closest('#send-btn')) return;
    const r = state.msgSettings || {};
    const refuse = [...document.querySelectorAll('[data-remove-chip]')].some(c => {
      const a = state.cached.accounts.find(x => x.id === c.dataset.removeChip);
      return a && (a.type === 'externe' ? !r.allowExternal : r.allowInternal === false);
    });
    if (refuse) { ev.stopPropagation(); showToast('Un destinataire n’est pas autorisé.', 'error'); }
  }, true);
  // Modèles de message
  document.addEventListener('change', ev => {
    if (ev.target.id !== 'template-select') return;
    const t = (state.msgSettings.templates || []).find(x => String(x.id) === ev.target.value);
    if (!t) return;
    document.getElementById('msg-subject').value = t.subject || t.name || '';
    document.querySelector('.rte-editor').textContent = t.body || t.content || '';
  });

  // Comptes : désactiver et réactiver
  envelopper('openAccountFiche', id => {
    const a = state.cached.accounts.find(x => x._id === id);
    if (!a || !canManageRole(a.role) || a.id === state.currentProfile.id) return;
    const b = document.createElement('button');
    b.className = 'btn btn-outline';
    b.textContent = a.active === false ? 'Réactiver' : 'Désactiver';
    b.onclick = async () => {
      const active = a.active === false;
      await fsSet('accounts', id, { active });
      a.active = active;
      logAction(active ? 'ACC_ENABLE' : 'ACC_DISABLE', a.id);
      closeModal(); openAccountsManager();
    };
    document.getElementById('modal-footer').prepend(b);
  });

  // Sondages : fermer et rouvrir (auteur ou direction)
  envelopper('renderSondages', () => {
    document.querySelectorAll('[data-results-survey]').forEach(r => {
      const s = state.cached.surveys.find(x => x._id === r.dataset.resultsSurvey);
      if (!s || (s.author !== state.currentProfile.id && !hasRank('direction'))) return;
      const b = document.createElement('button');
      b.className = 'btn btn-sm btn-outline';
      b.textContent = s.open ? 'Fermer le sondage' : 'Rouvrir';
      b.onclick = async () => {
        await fsSet('surveys', s._id, { open: !s.open });
        s.open = !s.open; renderSondages();
      };
      r.after(' ', b);
    });
  });

  // Modules bloqués : retirés du menu
  const menu = window.updateSidebar;
  window.updateSidebar = async () => {
    await menu();
    if (state.currentRole === 'admin') return;
    (state.cached.maintenance.blockedModules || []).forEach(m =>
      document.querySelector(`.nav-item[data-page="${m}"]`)?.remove());
  };
})();
