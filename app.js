// app.js

// ============================================
// 1. SILENT IDENTITY (No registration)
// ============================================
function getDeviceId() {
  let deviceId = localStorage.getItem('padelRioja_deviceId');
  if (!deviceId) {
    deviceId = 'dev_' + Math.random().toString(36).substring(2, 15);
    localStorage.setItem('padelRioja_deviceId', deviceId);
  }
  return deviceId;
}
const MI_DEVICE_ID = getDeviceId();
let myWhatsApp = localStorage.getItem('padelRioja_miWhatsapp') || '';
let myName = localStorage.getItem('padelRioja_miNombre') || '';

// ============================================
// 2. CLUBS DATA
// ============================================
const clubsInfo = {
  "Alos Pádel Indoor": { courts: 5, type: "Indoor", zone: "Logroño" },
  "Camping La Playa": { courts: 2, type: "Outdoor", zone: "Logroño" },
  "CDSM Hípica de Logroño": { courts: 8, type: "Outdoor", zone: "Logroño" },
  "Club Campo de Golf Logroño": { courts: 4, type: "Outdoor", zone: "Logroño" },
  "Club Deportivo Padrejón": { courts: 2, type: "Outdoor", zone: "Pradejón" },
  "Club Polideportivo Juventud Calahorra": { courts: 3, type: "Outdoor", zone: "Calahorra" },
  "C. D. M.l La Planilla": { courts: 4, type: "Outdoor", zone: "Calahorra" },
  "Complejo Deportivo El Mazo": { courts: 4, type: "Outdoor", zone: "Haro" },
  "Complejo Deportivo Municipal Las Norias": { courts: 6, type: "Outdoor", zone: "Logroño" },
  "El Campo de Logroño": { courts: 4, type: "Outdoor", zone: "Logroño" },
  "Fundación Cultural Recreativa Cantabria": { courts: 12, type: "Indoor + Outdoor", zone: "Logroño" },
  "Fuente Lavero": { courts: 4, type: "Outdoor", zone: "Arnedo" },
  "La Grajera Club de Pádel": { courts: 11, type: "Indoor + Outdoor", zone: "Logroño" },
  "Link Pádel Aqualar": { courts: 4, type: "Outdoor", zone: "Lardero" },
  "Nájera Centro Deporte y Ocio": { courts: 6, type: "Outdoor", zone: "Nájera" },
  "Padel Gym Spa Las Cañas": { courts: 8, type: "Indoor", zone: "Viana (Navarra)" },
  "Pádel La Ribera": { courts: 4, type: "Outdoor", zone: "Logroño" },
  "Pádel Maristas": { courts: 4, type: "Outdoor", zone: "Logroño" },
  "Pista Municipal Agoncillo": { courts: 1, type: "Outdoor", zone: "Agoncillo" },
  "Pistas municipales de Villamediana": { courts: 2, type: "Outdoor", zone: "Villamediana de Iregua" },
  "Polideportivo Municipal La Molineta": { courts: 2, type: "Outdoor", zone: "Alfaro" },
  "Spadel": { courts: 6, type: "Outdoor", zone: "Logroño" },
  "Villamediana de Iregua": { courts: 2, type: "Outdoor", zone: "Villamediana de Iregua" }
};

// ============================================
// 3. GLOBAL STATE
// ============================================
let currentTypeFilter = 'all';
let currentDateFilter = 'all';
let currentView = 'explore';
let adsCache = [];
let pendingLoginCallback = null;

// ============================================
// 3.1 WHATSAPP LOGIN
// ============================================
function isLoggedIn() {
  return myName !== '' && myWhatsApp !== '';
}

function showLoginModal(callback) {
  pendingLoginCallback = callback || null;
  document.getElementById('modal-login').classList.add('active');
}

function closeLoginModal() {
  document.getElementById('modal-login').classList.remove('active');
  pendingLoginCallback = null;
}

function loginFromModal(e) {
  e.preventDefault();
  const name = document.getElementById('login-nombre').value.trim();
  const whatsapp = document.getElementById('login-whatsapp').value.trim();
  if (!name || !whatsapp) return;
  myName = name;
  myWhatsApp = whatsapp;
  localStorage.setItem('padelRioja_miNombre', myName);
  localStorage.setItem('padelRioja_miWhatsapp', myWhatsApp);
  updateGreeting();
  closeLoginModal();
  if (pendingLoginCallback) pendingLoginCallback();
}

function requireLogin(callback) {
  if (isLoggedIn()) {
    callback();
  } else {
    showLoginModal(callback);
  }
}

// ============================================
// 4. FIRESTORE FUNCTIONS
// ============================================

async function loadAds() {
  const now = new Date();

  const snapshot = await db.collection('ads')
    .where('eventDateISO', '>=', now.toISOString())
    .orderBy('eventDateISO', 'asc')
    .get();

  adsCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  deleteExpiredAds();
  return adsCache;
}

function enableRealtime() {
  const now = new Date();

  db.collection('ads')
    .where('eventDateISO', '>=', now.toISOString())
    .orderBy('eventDateISO', 'asc')
    .onSnapshot(snapshot => {
      adsCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      if (currentView === 'explore') renderAds();
      else renderMyAds();
    });
}

async function deleteExpiredAds() {
  const cutoff = new Date();
  cutoff.setHours(cutoff.getHours() - 2);

  const snapshot = await db.collection('ads')
    .where('eventDateISO', '<', cutoff.toISOString())
    .where('status', '==', 'open')
    .get();

  const batch = db.batch();
  snapshot.docs.forEach(doc => batch.delete(doc.ref));
  if (snapshot.docs.length > 0) {
    await batch.commit();
    console.log(`Deleted ${snapshot.docs.length} expired ads`);
  }
}

async function createAdInCloud(ad) {
  try {
    await db.collection('ads').add(ad);
    return true;
  } catch (error) {
    console.error('Error creating ad:', error);
    alert('❌ Error al publicar. Inténtalo de nuevo.');
    return false;
  }
}

async function updateAd(id, changes) {
  try {
    await db.collection('ads').doc(id).update(changes);
    return true;
  } catch (error) {
    console.error('Error updating:', error);
    return false;
  }
}

async function deleteAdFromCloud(id) {
  try {
    await db.collection('ads').doc(id).delete();
    return true;
  } catch (error) {
    console.error('Error deleting:', error);
    return false;
  }
}

// ============================================
// 5. UI & RENDERING
// ============================================

function generateTimeOptions() {
  const selects = ['fecha-hora-inicio', 'fecha-hora-fin'];
  selects.forEach(id => {
    const select = document.getElementById(id);
    for (let h = 8; h <= 23; h++) {
      for (let m = 0; m < 60; m += 15) {
        const hStr = String(h).padStart(2, '0');
        const mStr = String(m).padStart(2, '0');
        const opt = document.createElement('option');
        opt.value = `${hStr}:${mStr}`;
        opt.textContent = `${hStr}:${mStr}`;
        select.appendChild(opt);
      }
    }
  });
}

function updateGreeting() {
  const greeting = document.getElementById('user-greeting');
  if (isLoggedIn()) {
    greeting.style.display = 'flex';
    document.getElementById('user-name-display').textContent = myName;
  } else {
    greeting.style.display = 'none';
  }
}

function changeUser() {
  if (!confirm('¿Borrar tus datos locales? Podrás publicar con otro nombre.')) return;
  myName = ''; myWhatsApp = '';
  localStorage.removeItem('padelRioja_miWhatsapp');
  localStorage.removeItem('padelRioja_miNombre');
  updateGreeting();
}

async function joinAd(id) {
  requireLogin(() => joinAdDirect(id));
}

async function joinAdDirect(id) {
  const ad = adsCache.find(a => a.id === id);
  if (!ad) return;

  const newInterested = (ad.interestedCount || 0) + 1;
  let newStatus = 'open';

  if (ad.type === 'sos') {
    if (newInterested >= parseInt(ad.spotsNeeded)) newStatus = 'completed';
  } else {
    if (newInterested >= parseInt(ad.lookingFor)) newStatus = 'completed';
  }

  const ok = await updateAd(id, { interestedCount: newInterested, status: newStatus });

  if (ok) {
    const eventDate = new Date(ad.eventDate);
    const dateStr = eventDate.toLocaleDateString('es-ES', { weekday:'short', day:'numeric', month:'short' });
    const timeRange = ad.timeStart && ad.timeEnd ? `${ad.timeStart} - ${ad.timeEnd}` : eventDate.toLocaleTimeString('es-ES', { hour:'2-digit', minute:'2-digit' });
    const where = ad.type === 'sos' ? `en ${ad.club}` : (clubsInfo[ad.zone] ? `en ${ad.zone} (${clubsInfo[ad.zone].courts} pistas)` : `en ${ad.zone || 'cualquier zona'}`);
    const waMsg = encodeURIComponent(`¡Hola ${ad.name}! He visto tu anuncio en PadelRioja para jugar ${where} el ${dateStr} de ${timeRange}. ¡Me apunto!`);
    window.open(`https://wa.me/34${ad.whatsapp}?text=${waMsg}`, '_blank');

    if (newStatus === 'completed') alert('✅ ¡Te has unido! El partido está COMPLETADO.');
  }
}

async function unsubscribeAd(id) {
  requireLogin(() => unsubscribeAdDirect(id));
}

async function unsubscribeAdDirect(id) {
  const ad = adsCache.find(a => a.id === id);
  if (!ad) return;

  const newInterested = Math.max(0, (ad.interestedCount || 0) - 1);
  let newStatus = ad.status;

  if (ad.status === 'completed') newStatus = 'open';

  const ok = await updateAd(id, { interestedCount: newInterested, status: newStatus });
  if (ok) alert('↩ Te has desapuntado.');
}

async function showView(view, e) {
  if (view === 'myads') {
    requireLogin(() => showViewDirect(view, e));
    return;
  }
  showViewDirect(view, e);
}

async function showViewDirect(view, e) {
  currentView = view;
  document.querySelectorAll('.header-btn').forEach(b => b.classList.remove('active'));
  e.target.classList.add('active');
  if (view === 'explore') {
    document.getElementById('vista-explorar').style.display = 'block';
    document.getElementById('vista-mios').style.display = 'none';
    renderAds();
  } else {
    document.getElementById('vista-explorar').style.display = 'none';
    document.getElementById('vista-mios').style.display = 'block';
    renderMyAds();
  }
}

function filterByType(type, e) {
  currentTypeFilter = type;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  e.target.classList.add('active');
  renderAds();
}

function filterByDate(period, e) {
  currentDateFilter = period;
  document.querySelectorAll('.date-filter-btn').forEach(b => b.classList.remove('active'));
  e.target.classList.add('active');
  renderAds();
}

function shareApp() {
  const url = window.location.href;
  const text = '🎾 PadelRioja - Encuentra partidos de pádel en La Rioja';
  if (navigator.share) {
    navigator.share({ title: 'PadelRioja', text, url });
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, '_blank');
  }
}

function shareAd(id) {
  const ad = adsCache.find(a => a.id === id);
  if (!ad) return;
  const eventDate = new Date(ad.eventDate);
  const dateStr = eventDate.toLocaleDateString('es-ES', { weekday:'short', day:'numeric', month:'short' });
  const timeRange = ad.timeStart && ad.timeEnd ? `${ad.timeStart} - ${ad.timeEnd}` : eventDate.toLocaleTimeString('es-ES', { hour:'2-digit', minute:'2-digit' });
  const where = ad.type === 'sos' ? ad.club : (clubsInfo[ad.zone] ? `${ad.zone} (${clubsInfo[ad.zone].courts} pistas, ${clubsInfo[ad.zone].type})` : (ad.zone || 'Cualquiera'));
  const level = ad.level;
  const spots = ad.type === 'sos' ? `Faltan ${ad.spotsNeeded}` : `Buscan ${ad.lookingFor}`;
  const text = `🎾 ¡${ad.type === 'sos' ? 'SOS Pádel' : 'Propuesta'} en PadelRioja!\n\n📍 ${where}\n📅 ${dateStr} de ${timeRange}\n🎯 ${level}\n👥 ${spots}\n💬 ${ad.message || ''}\n\n¡Entra y únete! ${window.location.href}`;
  if (navigator.share) {
    navigator.share({ title: 'PadelRioja', text });
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  }
}

function renderAds() {
  const now = new Date();
  let ads = adsCache.filter(a => (a.status === 'open' || a.status === 'completed') && new Date(a.eventDate) > now);

  if (currentDateFilter !== 'all') {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const endOfWeek = new Date(today);
    endOfWeek.setDate(endOfWeek.getDate() + 7);

    ads = ads.filter(a => {
      const d = new Date(a.eventDate);
      if (currentDateFilter === 'today') return d >= today && d < tomorrow;
      if (currentDateFilter === 'tomorrow') {
        const endOfTomorrow = new Date(tomorrow);
        endOfTomorrow.setDate(endOfTomorrow.getDate() + 1);
        return d >= tomorrow && d < endOfTomorrow;
      }
      if (currentDateFilter === 'week') return d >= today && d < endOfWeek;
      return true;
    });
  }

  ads = ads.sort((a, b) => {
    const aUrgent = a.type === 'sos' && parseInt(a.spotsNeeded) === 3 ? 0 : 1;
    const bUrgent = b.type === 'sos' && parseInt(b.spotsNeeded) === 3 ? 0 : 1;
    if (aUrgent !== bUrgent) return aUrgent - bUrgent;
    return new Date(a.eventDate) - new Date(b.eventDate);
  });
  if (currentTypeFilter !== 'all') ads = ads.filter(a => a.type === currentTypeFilter);

  const list = document.getElementById('listaAvisos');
  if (ads.length === 0) {
    list.innerHTML = '<div class="empty"><div class="empty-icon">🎾</div><p>No hay publicaciones activas.<br>¡Sé el primero en publicar!</p></div>';
    return;
  }

  list.innerHTML = ads.map(a => {
    const eventDate = new Date(a.eventDate);
    const dateStr = eventDate.toLocaleDateString('es-ES', { weekday:'short', day:'numeric', month:'short' });
    const timeRange = a.timeStart && a.timeEnd ? `${a.timeStart} - ${a.timeEnd}` : eventDate.toLocaleTimeString('es-ES', { hour:'2-digit', minute:'2-digit' });
    let extraInfo = '', urgentHtml = '', interestedHtml = '';
    const isUrgent = a.type === 'sos' && parseInt(a.spotsNeeded) === 3;
    const urgentClass = isUrgent ? 'urgente' : '';
    const interested = a.interestedCount || 0;

    if (isUrgent) urgentHtml = '<div class="urgente-text">🔥 ¡URGENTE! Solo somos 1, necesitamos 3 más</div>';

    if (a.type === 'sos') {
      const spotsLeft = Math.max(0, parseInt(a.spotsNeeded) - interested);
      if (spotsLeft === 0) {
        interestedHtml = `<div class="interesados-info" style="background:#D4EDDA;color:#155724;">✅ Ya hay ${interested} personas unidas</div>`;
      } else if (interested > 0) {
        interestedHtml = `<div class="interesados-info">👥 ${interested} unido${interested > 1 ? 's' : ''} (falta${spotsLeft > 1 ? 'n' : ''} ${spotsLeft})</div>`;
      }
      const clubData = clubsInfo[a.club] || { courts: '?', type: '?' };
      extraInfo = `<div class="aviso-club">📍 ${a.club}</div><div class="aviso-meta">${clubData.courts} pista${clubData.courts > 1 ? 's' : ''} · ${clubData.type}</div>`;
    } else {
      const spotsLeft = Math.max(0, parseInt(a.lookingFor) - interested);
      if (spotsLeft === 0) {
        interestedHtml = `<div class="interesados-info" style="background:#D4EDDA;color:#155724;">✅ ¡${interested} jugadores unidos!</div>`;
      } else {
        interestedHtml = `<div class="interesados-info">👥 ${interested} de ${a.lookingFor} unidos (falta${spotsLeft > 1 ? 'n' : ''} ${spotsLeft})</div>`;
      }
      const clubData = clubsInfo[a.zone];
      const zoneInfo = clubData ? `${a.zone} · ${clubData.courts} pistas · ${clubData.type}` : (a.zone || 'Cualquiera');
      extraInfo = `<div class="jugadores-info">👥 Buscando ${a.lookingFor} jugadores en total</div><div class="aviso-club">📍 ${zoneInfo}</div>`;
    }

    const badgeText = a.type === 'sos' ? (isUrgent ? '🔥 URGENTE' : `Faltan ${a.spotsNeeded}`) : 'Abierto';
    const isMine = a.ownerId === MI_DEVICE_ID && isLoggedIn();
    const isCompleted = a.status === 'completed';
    const completedBadge = isCompleted ? '✓ COMPLETADO' : badgeText;

    return `
      <div class="aviso ${a.type} ${urgentClass} ${isCompleted ? 'cerrado' : ''}">
        <div class="aviso-tipo">${a.type === 'sos' ? '🚨 SOS PÁDEL' : '💡 PROPUESTA'}${isCompleted ? ' · COMPLETADO' : ''}</div>
        ${urgenteHtml}
        <div class="aviso-header">
          <div>${extraInfo}<div class="aviso-info"><strong>${dateStr}</strong> de <strong>${timeRange}</strong></div></div>
          <div class="aviso-badge">${completedBadge}</div>
        </div>
        ${interestedHtml}
        <div class="aviso-info">
          <strong>Nivel:</strong> ${a.level}<br>
          <strong>${a.name} dice:</strong> ${a.message || (a.type === 'sos' ? 'Busco jugador.' : 'Busco gente para jugar.')}
        </div>
        ${isMine ? `
          <div class="aviso-actions">
            ${isCompleted ? `<button class="btn-action btn-cerrar" onclick="unsubscribeAd('${a.id}')">↩ Desapuntar 1</button>` : `<button class="btn-action btn-cerrar" onclick="closeAd('${a.id}')">✓ Cerrar</button>`}
            <button class="btn-action btn-borrar" onclick="deleteAd('${a.id}')">🗑️ Borrar</button>
          </div>
        ` : isCompleted ? `
          <div class="aviso-actions">
            <button class="btn-action btn-cerrar" onclick="unsubscribeAd('${a.id}')">↩ Desapuntar 1</button>
          </div>
        ` : `
          <button class="btn-whatsapp" onclick="joinAd('${a.id}')">💬 Unirme y contactar por WhatsApp</button>
        `}
        <button class="btn-share-ad" onclick="shareAd('${a.id}')">📤 Compartir</button>
      </div>
    `;
  }).join('');
}

function renderMyAds() {
  if (!isLoggedIn()) {
    document.getElementById('listaMisAvisos').innerHTML = '<div class="empty"><div class="empty-icon">🔒</div><p>Identifícate para ver tus anuncios.<br><br>¡Es gratis y sin registro!</p></div>';
    return;
  }

  let myAds = adsCache.filter(a => a.ownerId === MI_DEVICE_ID).sort((a, b) => new Date(b.eventDate) - new Date(a.eventDate));

  if (myAds.length === 0) {
    document.getElementById('listaMisAvisos').innerHTML = '<div class="empty"><div class="empty-icon">📋</div><p>No tienes anuncios publicados.<br>¡Crea tu primer anuncio!</p></div>';
    return;
  }

  document.getElementById('listaMisAvisos').innerHTML = myAds.map(a => {
    const eventDate = new Date(a.eventDate);
    const dateStr = eventDate.toLocaleDateString('es-ES', { weekday:'short', day:'numeric', month:'short' });
    const timeRange = a.timeStart && a.timeEnd ? `${a.timeStart} - ${a.timeEnd}` : eventDate.toLocaleTimeString('es-ES', { hour:'2-digit', minute:'2-digit' });
    let extraInfo = '', interestedHtml = '';

    if (a.type === 'sos') {
      const clubData = clubsInfo[a.club] || { courts: '?', type: '?' };
      extraInfo = `<div class="aviso-club">📍 ${a.club}</div><div class="aviso-meta">${clubData.courts} pista${clubData.courts > 1 ? 's' : ''} · ${clubData.type}</div>`;
    } else {
      const clubData = clubsInfo[a.zone];
      const zoneInfo = clubData ? `${a.zone} · ${clubData.courts} pistas · ${clubData.type}` : (a.zone || 'Cualquiera');
      extraInfo = `<div class="jugadores-info">👥 Buscando ${a.lookingFor} jugadores en total</div><div class="aviso-club">📍 ${zoneInfo}</div>`;
    }

    const interested = a.interestedCount || 0;
    if (interested > 0) {
      if (a.type === 'sos') {
        const spotsLeft = Math.max(0, parseInt(a.spotsNeeded) - interested);
        interestedHtml = `<div class="interesados-info">👥 ${interested} unido${interested > 1 ? 's' : ''} (falta${spotsLeft > 1 ? 'n' : ''} ${spotsLeft})</div>`;
      } else {
        interestedHtml = `<div class="interesados-info">👥 ${interested} de ${a.lookingFor} unidos</div>`;
      }
    }

    const statusClass = a.status === 'closed' || a.status === 'completed' ? 'cerrado' : '';
    const isUrgent = a.type === 'sos' && parseInt(a.spotsNeeded) === 3 && a.status === 'open';
    const urgentClass = isUrgent ? 'urgente' : '';
    let statusBadge = '';
    if (a.status === 'closed') statusBadge = 'CERRADO';
    else if (a.status === 'completed') statusBadge = '✓ COMPLETADO';
    else statusBadge = a.type === 'sos' ? (isUrgent ? '🔥 URGENTE' : `Faltan ${a.spotsNeeded}`) : 'Abierto';

    return `
      <div class="aviso ${a.type} ${statusClass} ${urgentClass}">
        <div class="aviso-tipo">${a.type === 'sos' ? '🚨 SOS PÁDEL' : '💡 PROPUESTA'}${a.status === 'closed' ? ' · CERRADO' : ''}${a.status === 'completed' ? ' · COMPLETADO' : ''}</div>
        <div class="aviso-header">
          <div>${extraInfo}<div class="aviso-info"><strong>${dateStr}</strong> de <strong>${timeRange}</strong></div></div>
          <div class="aviso-badge">${statusBadge}</div>
        </div>
        ${interestedHtml}
        <div class="aviso-info">
          <strong>Nivel:</strong> ${a.level}<br>
          <strong>Mensaje:</strong> ${a.message || (a.type === 'sos' ? 'Busco jugador.' : 'Busco gente para jugar.')}
        </div>
        ${a.status === 'open' ? `
          <div class="aviso-actions">
            <button class="btn-action btn-cerrar" onclick="closeAd('${a.id}')">✓ Marcar como Cerrado</button>
            <button class="btn-action btn-borrar" onclick="deleteAd('${a.id}')">🗑️ Borrar</button>
          </div>
        ` : a.status === 'completed' ? `
          <div class="aviso-actions">
            <button class="btn-action btn-cerrar" onclick="unsubscribeAd('${a.id}')">↩ Desapuntar 1</button>
            <button class="btn-action btn-borrar" onclick="deleteAd('${a.id}')">🗑️ Borrar</button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

async function closeAd(id) {
  if (!confirm('¿Marcar este anuncio como cerrado?')) return;
  const ok = await updateAd(id, { status: 'closed' });
  if (ok) alert('✅ Anuncio cerrado');
}

async function deleteAd(id) {
  if (!confirm('¿Borrar este anuncio permanentemente?')) return;
  const ok = await deleteAdFromCloud(id);
  if (ok) alert('🗑️ Anuncio borrado');
}

function selectType(type, e) {
  document.getElementById('tipo').value = type;
  document.querySelectorAll('.tipo-option').forEach(o => o.classList.remove('active'));
  e.currentTarget.classList.add('active');
  if (type === 'sos') {
    document.getElementById('campo-club').style.display = 'block';
    document.getElementById('campo-club').querySelector('select').required = true;
    document.getElementById('campo-zona').style.display = 'none';
    document.getElementById('campo-faltan').style.display = 'block';
    document.getElementById('campo-buscamos').style.display = 'none';
  } else {
    document.getElementById('campo-club').style.display = 'none';
    document.getElementById('campo-club').querySelector('select').required = false;
    document.getElementById('campo-zona').style.display = 'block';
    document.getElementById('campo-faltan').style.display = 'none';
    document.getElementById('campo-buscamos').style.display = 'block';
  }
}

function openModal() {
  document.getElementById('modal').classList.add('active');
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;
  const inputDay = document.getElementById('fecha-dia');
  inputDay.min = todayStr;
  inputDay.value = todayStr;
  let hours = now.getHours();
  let minutes = now.getMinutes();
  minutes = Math.ceil(minutes / 15) * 15;
  if (minutes >= 60) { hours++; minutes = 0; }
  if (hours > 23) { hours = 23; minutes = 45; }
  const startTime = String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
  document.getElementById('fecha-hora-inicio').value = startTime;
  let endHours = hours + 1;
  if (endHours > 23) endHours = 23;
  const endTime = String(endHours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
  document.getElementById('fecha-hora-fin').value = endTime;
  const notice = document.getElementById('autofill-notice');
  if (myName && myWhatsApp) {
    document.getElementById('nombre').value = myName;
    document.getElementById('whatsapp').value = myWhatsApp;
    notice.style.display = 'flex';
  } else {
    notice.style.display = 'none';
  }
  const sosBtn = document.querySelector('.tipo-option');
  selectType('sos', { currentTarget: sosBtn });
}

function closeModal() { document.getElementById('modal').classList.remove('active'); }

async function createAd(e) {
  e.preventDefault();
  const type = document.getElementById('tipo').value;
  const day = document.getElementById('fecha-dia').value;
  const startTime = document.getElementById('fecha-hora-inicio').value;
  const endTime = document.getElementById('fecha-hora-fin').value;
  const fullDate = `${day}T${startTime}`;

  const ad = {
    type, status: 'open', interestedCount: 0,
    ownerId: MI_DEVICE_ID,
    name: document.getElementById('nombre').value,
    whatsapp: document.getElementById('whatsapp').value,
    eventDate: fullDate,
    eventDateISO: new Date(fullDate).toISOString(),
    timeStart: startTime,
    timeEnd: endTime,
    level: document.getElementById('nivel').value,
    message: document.getElementById('mensaje').value
  };
  if (type === 'sos') {
    ad.club = document.getElementById('club').value;
    ad.spotsNeeded = parseInt(document.getElementById('faltan').value);
  } else {
    ad.zone = document.getElementById('zona').value;
    ad.lookingFor = parseInt(document.getElementById('buscamos').value);
  }

  const ok = await createAdInCloud(ad);
  if (ok) {
    myWhatsApp = ad.whatsapp;
    myName = ad.name;
    localStorage.setItem('padelRioja_miWhatsapp', myWhatsApp);
    localStorage.setItem('padelRioja_miNombre', myName);
    updateGreeting();
    closeModal();
    e.target.reset();
    alert('✅ ¡Publicado en PadelRioja! Todos los usuarios lo verán al instante.');
  }
}

// ============================================
// 6. INIT
// ============================================
generateTimeOptions();
updateGreeting();
enableRealtime();
