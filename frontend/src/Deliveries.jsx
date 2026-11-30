import { ClipboardCheck, Clock3, Copy, MapPin, Navigation, Package, Plus, Send, Truck } from 'lucide-react';
import './gps-desk.css';
import QRCode from 'qrcode-terminal/vendor/QRCode/index.js';
import { useEffect, useMemo, useRef, useState } from 'react';

export const events = { created: 'Créée', connected: 'Livreur connecté', started: 'En route', near: 'Arrivée proche', delivered: 'Livrée' };
export const clockLabel = seconds => new Intl.DateTimeFormat('fr-MA', {
  timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short',
}).format(seconds * 1000);

export async function deliveryRequest(path = '', { method = 'GET', token, data, signal } = {}) {
  const response = await fetch('/api/deliveries' + path, { method, cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000),
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(data && { 'Content-Type': 'application/json' }) },
    body: data ? JSON.stringify(data) : undefined });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error?.message || (typeof body?.detail === 'string' && body.detail) || 'Vérifiez les informations et réessayez.');
    error.status = response.status;
    error.details = body?.error;
    throw error;
  }
  return body;
}

async function resolvePlace(query) {
  const res = await fetch('/api/geocode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await res.json().catch(() => null);
  if (res.status === 409 && body?.error?.candidates) {
    return { ambiguous: true, candidates: body.error.candidates, message: body.error.message };
  }
  if (!res.ok) {
    throw new Error(body?.error?.message || 'Lieu introuvable.');
  }
  return { ambiguous: false, place: body };
}

function ShareLink({ title, url, phone = '' }) {
  const [feedback, setFeedback] = useState('');
  const field = useRef(null);
  const qr = useMemo(() => {
    const code = new QRCode(-1, 0);
    code.addData(url);
    code.make();
    return code;
  }, [url]);
  async function copy() {
    try { await navigator.clipboard.writeText(url); setFeedback('Lien copié.'); }
    catch { field.current.select(); setFeedback('Sélectionnez Copier dans le menu du navigateur.'); }
  }
  const message = title + ' · ' + url;
  return <section className="desk-share">
    <h3>{title}</h3>
    <svg width="160" height="160" viewBox={`-4 -4 ${qr.moduleCount + 8} ${qr.moduleCount + 8}`}
      role="img" aria-label={'QR code · ' + title} shapeRendering="crispEdges" style={{background:'var(--surface)'}}>
      <path fill="var(--text)" d={qr.modules.map((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : '').join('')).join('')} />
    </svg>
    <input ref={field} aria-label={title} value={url} readOnly />
    <div className="delivery-actions"><button type="button" onClick={copy}><Copy size={16} aria-hidden="true" /> Copier</button>
      <a href={'https://wa.me/' + phone.replace(/\D/g, '') + '?text=' + encodeURIComponent(message)}
        rel="noreferrer" target="_blank"><Send size={16} aria-hidden="true" /> WhatsApp</a></div>
    {feedback && <p role="status">{feedback}</p>}
  </section>;
}

export function deliveryStatus(item) {
  if (item.events.cancelled) return { label: 'Annulée', tone: 'closed', archived: true };
  if (item.events.delivered) return { label: 'Livrée', tone: 'complete', archived: true };
  if (item.expired) return { label: 'Lien expiré', tone: 'closed', archived: true };
  if (item.paused) return { label: 'Partage en pause', tone: 'paused', archived: false };
  const event = Object.keys(events).filter(key => item.events[key]).at(-1);
  return { label: events[event] || events.created, tone: event === 'created' ? 'ready' : 'moving', archived: false };
}

function DeliveryRow({ item, status, cancel, cancelling }) {
  return <li className="desk-row">
    <span className="desk-row-icon" aria-hidden="true"><Package size={21} /></span>
    <div className="desk-row-content">
      <span className={'desk-status desk-status-' + status.tone}>{status.label}</span>
      <h3>{item.origin} <span aria-label="vers">→</span> {item.destination}</h3>
      {!item.events.cancelled && <p><Clock3 size={14} aria-hidden="true" />
        {item.events.delivered ? 'Arrivée' : 'Arrivée prévue'} · {clockLabel(item.eta)}</p>}
    </div>
    <div className="desk-row-actions">
      {!item.expired && <a className="desk-track" href={'#/suivi?livraison=' + item.id}>
        <Navigation size={15} aria-hidden="true" /> Ouvrir le suivi GPS</a>}
      {!status.archived && <button className="desk-cancel" disabled={cancelling} type="button"
        onClick={() => cancel(item)}>{cancelling ? 'Annulation…' : 'Annuler la livraison'}</button>}
    </div>
  </li>;
}

export default function Deliveries({ tripConfig, onExpired }) {
  const [list, setList] = useState(null), [form, setForm] = useState(false);
  const [receipt, setReceipt] = useState(null), [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [filter, setFilter] = useState('all');
  const [opening, setOpening] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const [version, setVersion] = useState(0);
  const [ambiguity, setAmbiguity] = useState(null);
  const [confirmed, setConfirmed] = useState({ departure: null, arrival: null });
  const depRef = useRef(null), arrRef = useRef(null);
  useEffect(() => {
    const ctrl = new AbortController();
    let timer;
    async function reload() {
      try { const result = await deliveryRequest('', { signal: ctrl.signal }); setList(result); setListError(''); }
      catch (failure) {
        if (ctrl.signal.aborted) return;
        if (failure.status === 401) { onExpired(); return; }
        setListError(failure.message);
      }
      if (!ctrl.signal.aborted) timer = setTimeout(reload, 15000);
    }
    reload();
    return () => { ctrl.abort(); clearTimeout(timer); };
  }, [version, onExpired]);

  const [schedule, setSchedule] = useState(tripConfig);
  async function refreshSchedule() {
    const response = await fetch('/api/config', { cache: 'no-store' });
    if (!response.ok) throw new Error('Impossible de charger les horaires. Réessayez.');
    const current = await response.json();
    setSchedule(current);
    return current;
  }

  async function openForm() {
    if (opening) return;
    setOpening(true);
    try {
      await refreshSchedule();
      setReceipt(null); setError(''); setAmbiguity(null);
      setConfirmed({ departure: null, arrival: null }); setForm(true);
    } catch (failure) { setListError(failure.message); }
    finally { setOpening(false); }
  }

  async function create(event) {
    event.preventDefault();
    if (pending) return;
    const field = Array.from(event.currentTarget.elements).find(input => input.willValidate && !input.validity.valid);
    if (field) {
      const label = field.labels?.[0]?.textContent || 'Champ';
      setError(label + ' : ' + (field.validity.valueMissing ? 'ce champ est obligatoire.' : field.validationMessage));
      field.focus();
      return;
    }
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!/^\+?[\d ()-]+$/.test(values.phone.trim()) || !/^\d{7,15}$/.test(values.phone.replace(/\D/g, ''))) {
      setError('Téléphone du livreur : saisissez de 7 à 15 chiffres, par exemple +212612345678.');
      event.currentTarget.elements.phone.focus();
      return;
    }
    values.urban = values.urban === 'true';
    setPending(true); setError(''); setAmbiguity(null);
    try {
      const current = await refreshSchedule();
      if (values.departure_time < current.min_departure || values.departure_time > current.max_departure) {
        setError('Choisissez un départ entre ' + current.min_departure.replace('T', ' à ') +
          ' et ' + current.max_departure.replace('T', ' à ') + ' (heure du Maroc).');
        return;
      }
      let depPayload = values.departure;
      if (confirmed.departure?.label === values.departure) {
        depPayload = { label: confirmed.departure.label, lat: confirmed.departure.lat, lon: confirmed.departure.lon };
      } else {
        const depRes = await resolvePlace(values.departure);
        if (depRes.ambiguous) {
          setAmbiguity({ field: 'departure', candidates: depRes.candidates });
          setError(depRes.message);
          setPending(false);
          return;
        }
        depPayload = { label: depRes.place.label, lat: depRes.place.lat, lon: depRes.place.lon };
        setConfirmed(prev => ({ ...prev, departure: depPayload }));
      }

      let arrPayload = values.arrival;
      if (confirmed.arrival?.label === values.arrival) {
        arrPayload = { label: confirmed.arrival.label, lat: confirmed.arrival.lat, lon: confirmed.arrival.lon };
      } else {
        const arrRes = await resolvePlace(values.arrival);
        if (arrRes.ambiguous) {
          setAmbiguity({ field: 'arrival', candidates: arrRes.candidates });
          setError(arrRes.message);
          setPending(false);
          return;
        }
        arrPayload = { label: arrRes.place.label, lat: arrRes.place.lat, lon: arrRes.place.lon };
        setConfirmed(prev => ({ ...prev, arrival: arrPayload }));
      }

      values.departure = depPayload;
      values.arrival = arrPayload;
      const result = await deliveryRequest('', { method: 'POST', data: values });
      setReceipt({ ...result, phone: values.phone }); setForm(false); setConfirmed({ departure: null, arrival: null }); setVersion(v => v + 1);
    } catch (failure) {
      if (failure.status === 401) onExpired();
      else setError(failure.name === 'TimeoutError' ? 'Le serveur met du temps à répondre. Vérifiez la liste des livraisons avant de réessayer.' : failure.message);
    } finally { setPending(false); }
  }
  async function cancel(item) {
    if (cancelling || !window.confirm('Annuler cette livraison et arrêter le partage GPS ?')) return;
    setCancelling(item.id);
    try {
      await deliveryRequest('/' + item.id + '/cancel', { method: 'POST' });
      setReceipt(current => current?.id === item.id ? null : current);
      setVersion(v => v + 1);
    } catch (failure) {
      if (failure.status === 401) onExpired();
      else setListError(failure.message);
    } finally { setCancelling(null); }
  }

  const rows = (list?.deliveries || []).map(item => ({ item, status: deliveryStatus(item) }));
  const archived = rows.filter(row => row.status.archived);
  const active = rows.filter(row => !row.status.archived);
  const filters = [
    { id: 'all', label: 'Toutes', rows }, { id: 'active', label: 'En cours', rows: active },
    { id: 'archived', label: 'Historique', rows: archived },
  ];
  const visible = filters.find(option => option.id === filter).rows;
  return <div className="gps-desk">
    <header className="desk-hero">
      <div className="desk-hero-content">
        <h1>Mes livraisons</h1>
        <p>Retrouvez vos trajets et leur heure d’arrivée prévue.</p>
        {!form && <button className="desk-new" disabled={opening} onClick={openForm}>
          <Plus size={18} aria-hidden="true" />{opening ? 'Ouverture…' : 'Nouvelle livraison'}</button>}
      </div>
    </header>
    <a className="desk-history-link" href="#/historique">Consulter mon historique et mes statistiques <span aria-hidden="true">→</span></a>
    {form && <form className="desk-form" noValidate aria-labelledby="desk-form-title" aria-busy={pending} onSubmit={create}>
      <h2 id="desk-form-title">Nouvelle livraison</h2>
      <fieldset><legend><MapPin size={17} aria-hidden="true" /> Itinéraire</legend>
      <div className="desk-fields">
      <datalist id="delivery-cities">{tripConfig?.cities.map(city => <option key={city} value={city} />)}</datalist>
      <label>Départ<input ref={depRef} name="departure" list="delivery-cities" required placeholder="Casablanca" onChange={() => { setAmbiguity(null); setConfirmed(prev => ({ ...prev, departure: null })); }} /></label>
      <label>Destination<input ref={arrRef} name="arrival" list="delivery-cities" required placeholder="Rabat" onChange={() => { setAmbiguity(null); setConfirmed(prev => ({ ...prev, arrival: null })); }} /></label>
      <label>Départ · heure du Maroc<input type="datetime-local" name="departure_time" defaultValue={schedule?.default_departure} min={schedule?.min_departure} max={schedule?.max_departure} required /></label>
      <label>Type de trajet<select name="urban"><option value="false">Interurbain</option><option value="true">Urbain</option></select></label>
      </div></fieldset>
      <fieldset><legend><Truck size={17} aria-hidden="true" /> Contacts</legend>
      <div className="desk-fields"><label>Téléphone du livreur<input type="tel" name="phone" required placeholder="+212…" /></label>
      <label>E-mail du livreur (facultatif)<input type="email" name="driver_email" /></label>
      <label>E-mail du destinataire (facultatif)<input type="email" name="recipient_email" /></label>
      </div></fieldset>
      <p className="desk-form-note">{list?.email_enabled ? 'Les contacts renseignés recevront leur lien par e-mail.' : 'Envoi par e-mail indisponible. Partagez les liens par copie, QR code ou WhatsApp.'}</p>
      {ambiguity && (
        <div className="desk-candidates">
          <p style={{ margin: 0, fontWeight: 600 }}>Précisez {ambiguity.field === 'departure' ? 'le départ' : 'la destination'} :</p>
          {ambiguity.candidates.map((cand, i) => (
            <button key={i} type="button" onClick={() => {
              const target = ambiguity.field === 'departure' ? depRef.current : arrRef.current;
              if (target) target.value = cand.label;
              setConfirmed(prev => ({ ...prev, [ambiguity.field]: { label: cand.label, lat: cand.lat, lon: cand.lon } }));
              setAmbiguity(null);
              setError('');
            }}>
              <MapPin size={16} aria-hidden="true" /> {cand.label}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {pending && <p role="status">Calcul du trajet et préparation des liens…</p>}
      <div className="desk-form-actions"><button type="submit" className="desk-submit" disabled={pending}>{pending ? 'Création en cours…' : 'Créer la livraison'}</button>
      <button type="button" disabled={pending} onClick={() => setForm(false)}>Annuler</button></div>
    </form>}
    {listError && <p role="alert">{listError}</p>}
    {receipt && <section className="desk-receipt"><h2><ClipboardCheck size={22} aria-hidden="true" /> Livraison créée</h2><p>Conservez ces liens privés avant de quitter cette page.</p>
      {['localhost', '127.0.0.1'].includes(new URL(receipt.links.driver).hostname) &&
        <p role="status">Ces liens fonctionnent sur cet ordinateur. Pour un téléphone, configurez une adresse HTTPS publique puis créez une livraison depuis cette adresse.</p>}
      {receipt.mail.length > 0 && <p role="status">{receipt.mail.includes('failed') ? 'Certains e-mails n’ont pas pu être envoyés. Partagez les liens ci-dessous.' : 'E-mails transmis au service d’envoi.'}</p>}
      <div className="delivery-columns"><ShareLink title="Lien du livreur" url={receipt.links.driver} phone={receipt.phone} />
        <ShareLink title="Lien de suivi" url={receipt.links.viewer} /></div></section>}
    {!list && !error && <p role="status">Chargement des livraisons…</p>}
    {list && (rows.length ? <section className="desk-list" aria-label="Liste des livraisons">
      <div className="desk-filters" role="group" aria-label="Filtrer les livraisons">
        {filters.map(option => <button key={option.id} type="button"
          aria-pressed={option.id === filter} onClick={() => setFilter(option.id)}>
          {option.label} <span>{option.rows.length}</span></button>)}
      </div>
      {visible.length ? <ul>{visible.map(({ item, status }) => <DeliveryRow key={item.id}
        item={item} status={status} cancel={cancel} cancelling={cancelling === item.id} />)}</ul>
        : <p className="desk-empty" role="status">{filter === 'active' ? 'Aucune livraison en cours.' : 'Aucune livraison dans l’historique.'}</p>}
    </section> : !form && <section className="desk-empty">
      <Package size={30} aria-hidden="true" /><h2>Aucune livraison pour le moment</h2>
      <p>Créez votre premier trajet pour inviter le livreur.</p>
    </section>)}
  </div>;
}
